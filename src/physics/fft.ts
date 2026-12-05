/** 基2 FFT 与加速度信号分析(自写) */

export function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cwr = 1, cwi = 0;
      for (let j = 0; j < len / 2; j++) {
        const ur = re[i + j], ui = im[i + j];
        const vr = re[i + j + len / 2] * cwr - im[i + j + len / 2] * cwi;
        const vi = re[i + j + len / 2] * cwi + im[i + j + len / 2] * cwr;
        re[i + j] = ur + vr; im[i + j] = ui + vi;
        re[i + j + len / 2] = ur - vr; im[i + j + len / 2] = ui - vi;
        const nwr = cwr * wr - cwi * wi;
        cwi = cwr * wi + cwi * wr;
        cwr = nwr;
      }
    }
  }
}

export interface AccelAnalysis {
  domFreq: number;   // 主频 Hz
  rmsAmp: number;    // 位移 RMS m (主频带内折算)
  peakAmp: number;   // 峰值估计 m
  spectrum: Float32Array; // 幅值谱(位移, m)
  freqAxis: Float32Array;
}

/** 加速度 → 频域二次积分 → 位移谱; 取 0.2~5Hz 带内主频 */
export function analyzeAccel(acc: Float32Array, dt: number): AccelAnalysis {
  const n0 = acc.length;
  let n = 1;
  while (n < n0) n <<= 1;
  n = Math.min(n, 1 << 16);
  const re = new Float64Array(n), im = new Float64Array(n);
  // 去均值 + Hann 窗
  let mean = 0;
  for (let i = 0; i < n0; i++) mean += acc[i];
  mean /= n0;
  for (let i = 0; i < Math.min(n0, n); i++) {
    const w = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (Math.min(n0, n) - 1)));
    re[i] = (acc[i] - mean) * w;
  }
  fft(re, im);
  const df = 1 / (n * dt);
  const half = n >> 1;
  const spectrum = new Float32Array(half);
  const freqAxis = new Float32Array(half);
  let domBin = 0, domVal = 0;
  for (let k = 1; k < half; k++) {
    const f = k * df;
    freqAxis[k] = f;
    const aMag = (2 / n) * Math.hypot(re[k], im[k]); // 加速度幅值
    // 频域二次积分: 除以 ω², 带外衰减
    const w2 = (2 * Math.PI * f) ** 2;
    spectrum[k] = f >= 0.2 && f <= 5 ? aMag / w2 : 0;
    if (spectrum[k] > domVal) { domVal = spectrum[k]; domBin = k; }
  }
  // 主频带 ±2 bin 能量折算 RMS 位移
  let p = 0;
  for (let k = Math.max(1, domBin - 2); k <= Math.min(half - 1, domBin + 2); k++) {
    p += spectrum[k] * spectrum[k];
  }
  const rmsAmp = Math.sqrt(p / 2) * 0.7; // 窗函数能量修正近似
  return {
    domFreq: domBin * df,
    rmsAmp,
    peakAmp: rmsAmp * Math.SQRT2 * 1.8, // 峰值因子经验值
    spectrum, freqAxis,
  };
}

/** 解析加速度 CSV: 两列 time,acc 或单列 acc(需给定采样率) */
export function parseAccelCSV(text: string): { dt: number; acc: Float32Array } {
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith('#'));
  const rows: number[][] = [];
  for (const l of lines) {
    const v = l.split(/[,;\t]/).map(Number);
    if (!v.some(Number.isNaN)) rows.push(v);
  }
  if (rows.length < 8) throw new Error('有效数据行不足');
  const twoCol = rows[0].length >= 2;
  const acc = new Float32Array(rows.length);
  rows.forEach((r, i) => { acc[i] = twoCol ? r[1] : r[0]; });
  const dt = twoCol ? (rows[1][0] - rows[0][0]) : 0.01;
  return { dt: dt > 0 ? dt : 0.01, acc };
}
