/**
 * 数值验证: 在 Node 中驱动构建后的 sim.worker, 验证
 *  1) 风雨窗口内无阻尼器 → 振幅增长至极限环
 *  2) 中途启用阻尼器 → 振幅显著衰减
 *  3) 全程有阻尼器 → 振幅保持低位
 *  4) 160 索 × 3 模态的计算耗时(性能余量)
 * 运行: node scripts/verify-sim.mjs
 */
import { readdirSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('../dist/assets/', import.meta.url));
const workerFile = readdirSync(dir).find(f => f.startsWith('sim.worker') && f.endsWith('.js'));
if (!workerFile) { console.error('未找到构建产物, 先运行 npm run build'); process.exit(1); }

const frames = [];
globalThis.postMessage = (msg) => { if (msg.type === 'frame') frames.push(msg); };
globalThis.onmessage = null; // worker 模块会赋值它

await import(pathToFileURL(dir + workerFile).href);
const send = (m) => globalThis.onmessage({ data: m });

// 160 根合成索, 参数与 bridge/model.ts 同分布
const NC = 160, NM = 3;
const cables = [];
for (let i = 0; i < NC; i++) {
  const L = 60 + i * 1.25;
  const m = 42 + 0.09 * L;
  const f1 = Math.min(2.4, Math.max(0.42, 118 / L));
  const T = m * (2 * L * f1) ** 2;
  const base = Math.PI / L * Math.sqrt(T / m);
  cables.push({
    omega: [base, 2 * base, 3 * base],
    zetaStruct: 0.0012, mass: m, length: L, inclination: 0.5,
  });
}

// 恒定风雨窗口气象: U=12m/s, 雨10mm/h, 横桥向, 1200s
const WN = 1200;
const weather = {
  dt: 1, n: WN,
  wind: new Float32Array(WN).fill(12),
  dir: new Float32Array(WN).fill(90),
  rain: new Float32Array(WN).fill(10),
};

const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
const lastAmp = () => median(Array.from(frames[frames.length - 1].amp ? new Float32Array(frames[frames.length - 1].amp) : []));

function ampMedian() {
  const f = frames[frames.length - 1];
  return median(Array.from(new Float32Array(f.amp)));
}
function maxAmpMedian() {
  const f = frames[frames.length - 1];
  return median(Array.from(new Float32Array(f.maxAmp)));
}

send({ type: 'init', cables, dt: 0.02, weather });
send({ type: 'damper', c: 0, height: 0, enabled: false });

// 1) 无阻尼器, 200s
send({ type: 'run', seconds: 200 });
const grown = maxAmpMedian();
console.log(`[1] 无阻尼器 200s 后最大振幅中位数: ${grown.toFixed(3)} m`);
const pass1 = grown > 0.15;
console.log(`    ${pass1 ? 'PASS' : 'FAIL'} 振幅增长至极限环 (>0.15m)`);

// 2) 启用中型阻尼器(30kN·s/m, 2.5m), 再跑 120s
send({ type: 'damper', c: 30000, height: 2.5, enabled: true });
const before = ampMedian();
send({ type: 'run', seconds: 120 });
const after = ampMedian();
console.log(`[2] 加阻尼器前 ${before.toFixed(3)} m → 120s 后 ${after.toFixed(3)} m (衰减比 ${(after / before).toFixed(3)})`);
const pass2 = after < before * 0.3;
console.log(`    ${pass2 ? 'PASS' : 'FAIL'} 振幅显著衰减 (<30%)`);

// 3) 重置, 全程有阻尼器
send({ type: 'reset' });
send({ type: 'run', seconds: 200 });
const suppressed = maxAmpMedian();
console.log(`[3] 全程有阻尼器 200s 最大振幅中位数: ${suppressed.toFixed(3)} m`);
const pass3 = suppressed < 0.1;
console.log(`    ${pass3 ? 'PASS' : 'FAIL'} 振幅被抑制 (<0.1m)`);

// 4) 性能: 600s 仿真 = 30000 步 × 160 索 × 3 模态
send({ type: 'reset' });
const t0 = performance.now();
send({ type: 'run', seconds: 600 });
const ms = performance.now() - t0;
console.log(`[4] 600s 仿真(30000步×160索) 耗时 ${ms.toFixed(0)} ms → 每步 ${(ms / 30000).toFixed(3)} ms`);
const pass4 = ms / 30000 < 1; // 实时 tick 预算 40ms/5步=8ms, 余量充足
console.log(`    ${pass4 ? 'PASS' : 'FAIL'} 计算耗时远低于实时预算`);

// 5) 水线角在合理范围
const f = frames[frames.length - 1];
const betas = Array.from(new Float32Array(f.beta));
const bMin = Math.min(...betas), bMax = Math.max(...betas);
const pass5 = bMin > 0 && bMax < 2;
console.log(`[5] 水线角范围 [${bMin.toFixed(2)}, ${bMax.toFixed(2)}] rad ${pass5 ? 'PASS' : 'FAIL'}`);

const all = pass1 && pass2 && pass3 && pass4 && pass5;
console.log(all ? '\n全部通过 ✓' : '\n存在失败项 ✗');
process.exit(all ? 0 : 1);
