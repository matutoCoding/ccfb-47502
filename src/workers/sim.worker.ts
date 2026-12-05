/**
 * 拉索振动仿真 Worker。
 *
 * 动力学模型(自写):
 * - 每根索取前 3 阶模态, 每阶为独立振子, 模态坐标 q_n:
 *     q̈_n + 2ζω q̇_n + ω²q_n = F_aero + F_noise
 * - 风雨激振(RWIV): 降雨在索表面形成上水线, 水线位置随来流与索运动振荡,
 *   准定常气动力在临界风速窗口内产生负阻尼; 用 van der Pol 型饱和项
 *   (1-(A/A_lim)²) 限制振幅, 形成极限环。
 * - 阻尼器: 粘性阻尼器提供正模态阻尼比 ζ_n = c·sin²(nπa/L)/(mLω_n),
 *   与负气动阻尼叠加; 净阻尼>0 时振幅按 e^(-ζωt) 衰减。
 * - 水线角 β: 平衡位置随风速变化, 并随索一阶模态振荡, 幅值随雨强缩放。
 */

import { N_MODES } from '../types';

interface CableInit {
  omega: number[];      // N_MODES
  zetaStruct: number;
  mass: number;         // kg/m
  length: number;
  inclination: number;  // rad
}

interface InitMsg {
  type: 'init';
  cables: CableInit[];
  dt: number;
  weather: { dt: number; n: number; wind: Float32Array; dir: Float32Array; rain: Float32Array };
}
interface DamperMsg { type: 'damper'; c: number; height: number; enabled: boolean }
interface RunMsg { type: 'run'; seconds: number }
interface CtrlMsg { type: 'start' | 'pause' | 'reset' }
type Msg = InitMsg | DamperMsg | RunMsg | CtrlMsg;

// ---- 模型常数 ----
const RHO = 1.225;            // 空气密度 kg/m³
const U_CRIT = 12.0;          // 风雨激振临界风速 m/s
const U_SIGMA = 4.2;          // 风速窗口宽度
const AERO_GAIN = 0.008;      // 负阻尼增益(由 Scruton 数/质量阻尼参数折算)
const A_LIM_BASE = 0.35;      // 极限环振幅基准 m
const NOISE_F = 0.012;        // 背景湍流激励强度

let NC = 0;
let dt = 0.02;
let simT = 0;
let running = false;
let timer: ReturnType<typeof setInterval> | null = null;

// 每索状态
let omega: Float32Array;      // NC*3
let zetaS: Float32Array;      // NC
let mass: Float32Array;
let len: Float32Array;
let incl: Float32Array;
let q: Float32Array;          // NC*3 模态位移
let v: Float32Array;          // NC*3 模态速度
let zetaDamp: Float32Array;   // NC*3 阻尼器附加阻尼比
let beta: Float32Array;       // NC 水线角
let amp: Float32Array;        // NC 当前包络
let maxAmp: Float32Array;     // NC 历史最大
let phase: Float32Array;      // NC 水线振荡相位
let rngState: Uint32Array;

// 气象序列
let wDt = 1, wN = 0;
let wWind: Float32Array, wDir: Float32Array, wRain: Float32Array;

// 阻尼器配置
let dampC = 0, dampHeight = 0, dampEnabled = false;

function rand(i: number): number {
  let s = rngState[i];
  s ^= s << 13; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
  rngState[i] = s;
  return s / 0xffffffff;
}

function weatherAt(t: number, out: { u: number; dir: number; rain: number }) {
  const x = t / wDt;
  const i = Math.min(wN - 2, Math.max(0, Math.floor(x)));
  const f = Math.min(1, Math.max(0, x - i));
  out.u = wWind[i] * (1 - f) + wWind[i + 1] * f;
  out.dir = wDir[i] * (1 - f) + wDir[i + 1] * f;
  out.rain = wRain[i] * (1 - f) + wRain[i + 1] * f;
}

function recomputeDamper() {
  for (let i = 0; i < NC; i++) {
    const sinI = Math.max(0.05, Math.sin(incl[i]));
    const a = dampEnabled ? dampHeight / sinI : 0; // 竖直高度→沿索距离
    for (let n = 1; n <= N_MODES; n++) {
      const k = i * N_MODES + (n - 1);
      if (!dampEnabled || dampC <= 0 || a <= 0) { zetaDamp[k] = 0; continue; }
      const s = Math.sin((n * Math.PI * a) / len[i]);
      zetaDamp[k] = (dampC * s * s) / (mass[i] * len[i] * omega[k]);
    }
  }
}

const w = { u: 0, dir: 0, rain: 0 };

function step() {
  simT += dt;
  weatherAt(simT, w);
  // 风雨窗口与雨强因子
  const dU = (w.u - U_CRIT) / U_SIGMA;
  const windWin = Math.exp(-dU * dU);
  const rainF = Math.min(1, w.rain / 8);
  // 风向因子: 90°=横桥向最不利
  const dirF = Math.sin((w.dir * Math.PI) / 180) ** 2;
  const rwiv = AERO_GAIN * windWin * rainF * dirF; // 负阻尼强度

  for (let i = 0; i < NC; i++) {
    // 水线角: 平衡位置随风速 + 随索一阶模态振荡
    const k1 = i * N_MODES;
    const betaEq = 0.9 - 0.02 * w.u; // rad, 上风侧水线
    phase[i] += omega[k1] * dt;
    beta[i] = betaEq + 0.25 * rainF * windWin * Math.sin(phase[i] + i * 0.7);

    let aMax = 0;
    for (let n = 0; n < N_MODES; n++) {
      const k = i * N_MODES + n;
      const om = omega[k];
      const zetaPos = zetaS[i] + zetaDamp[k]; // 正阻尼: 结构+阻尼器
      // 振幅包络(能量等效)
      const A = Math.sqrt(q[k] * q[k] + (v[k] / om) * (v[k] / om));
      const aLim = A_LIM_BASE * (1 + 0.15 * n);
      // van der Pol 饱和: 负阻尼随振幅趋近极限环而失效
      const sat = 1 - (A * A) / (aLim * aLim);
      const zetaAero = n === 0 ? -rwiv * sat : -rwiv * 0.25 * sat; // 一阶为主
      const acc = -om * om * q[k] - 2 * (zetaPos + zetaAero) * om * v[k]
        + (rand(i) - 0.5) * 2 * NOISE_F * (1 + w.u * 0.05);
      v[k] += acc * dt;
      q[k] += v[k] * dt;
      if (n === 0) aMax = A;
    }
    amp[i] = aMax;
    if (aMax > maxAmp[i]) maxAmp[i] = aMax;
  }
}

// 帧缓冲: 转移后重新分配(每帧约2KB, 开销可忽略)
function emitFrame() {
  const fq = new Float32Array(q);
  const fb = new Float32Array(beta);
  const fa = new Float32Array(amp);
  const fm = new Float32Array(maxAmp);
  (postMessage as any)({
    type: 'frame', t: simT,
    q: fq.buffer, beta: fb.buffer, amp: fa.buffer, maxAmp: fm.buffer,
  }, [fq.buffer, fb.buffer, fa.buffer, fm.buffer]);
}

function loop() {
  // 每 tick 推进 5 步(0.1s 仿真), 每 2 tick 发一帧 → 帧率约25fps
  for (let s = 0; s < 5; s++) step();
  emitFrame();
  if (simT >= wN * wDt) {
    pause();
    (postMessage as any)({ type: 'done', t: simT });
    emitFrame();
  }
}

function pause() {
  running = false;
  if (timer !== null) { clearInterval(timer); timer = null; }
}

onmessage = (e: MessageEvent<Msg>) => {
  const m = e.data;
  if (m.type === 'init') {
    NC = m.cables.length;
    dt = m.dt;
    omega = new Float32Array(NC * N_MODES);
    zetaS = new Float32Array(NC);
    mass = new Float32Array(NC);
    len = new Float32Array(NC);
    incl = new Float32Array(NC);
    q = new Float32Array(NC * N_MODES);
    v = new Float32Array(NC * N_MODES);
    zetaDamp = new Float32Array(NC * N_MODES);
    beta = new Float32Array(NC);
    amp = new Float32Array(NC);
    maxAmp = new Float32Array(NC);
    phase = new Float32Array(NC);
    rngState = new Uint32Array(NC);
    m.cables.forEach((c, i) => {
      for (let n = 0; n < N_MODES; n++) omega[i * N_MODES + n] = c.omega[n];
      zetaS[i] = c.zetaStruct;
      mass[i] = c.mass; len[i] = c.length; incl[i] = c.inclination;
      phase[i] = i * 0.7;
      rngState[i] = (1234 + i * 7919) >>> 0;
    });
    wDt = m.weather.dt; wN = m.weather.n;
    wWind = new Float32Array(m.weather.wind);
    wDir = new Float32Array(m.weather.dir);
    wRain = new Float32Array(m.weather.rain);
    simT = 0;
    recomputeDamper();
    emitFrame();
  } else if (m.type === 'damper') {
    dampC = m.c; dampHeight = m.height; dampEnabled = m.enabled;
    recomputeDamper();
  } else if (m.type === 'run') {
    // 快进: 同步推进指定秒数, 定期发帧
    if (NC === 0) return;
    pause();
    const steps = Math.floor(m.seconds / dt);
    for (let s = 0; s < steps; s++) {
      step();
      if (s % 100 === 99) emitFrame();
      if (simT >= wN * wDt) break;
    }
    emitFrame();
    if (simT >= wN * wDt) (postMessage as any)({ type: 'done', t: simT });
  } else if (m.type === 'start') {
    if (!running && NC > 0) { running = true; timer = setInterval(loop, 40); }
  } else if (m.type === 'pause') {
    pause();
  } else if (m.type === 'reset') {
    pause();
    q.fill(0); v.fill(0); amp.fill(0); maxAmp.fill(0);
    simT = 0;
    emitFrame();
  }
};
