/** 极简 canvas 图表(折线/柱状), 避免引入图表库 */

export interface LineSeries { data: ArrayLike<number>; color: string; label?: string; }

export function lineChart(
  canvas: HTMLCanvasElement,
  series: LineSeries[],
  opts: { xLabel?: string; yLabel?: string; yMin?: number; yMax?: number; hLine?: number } = {},
) {
  const ctx = canvas.getContext('2d')!;
  const W = canvas.width = canvas.clientWidth * devicePixelRatio;
  const H = canvas.height = canvas.clientHeight * devicePixelRatio;
  ctx.clearRect(0, 0, W, H);
  const padL = 46 * devicePixelRatio, padR = 10 * devicePixelRatio;
  const padT = 12 * devicePixelRatio, padB = 26 * devicePixelRatio;
  const iw = W - padL - padR, ih = H - padT - padB;

  let yMin = opts.yMin ?? Infinity, yMax = opts.yMax ?? -Infinity;
  if (yMin === Infinity || yMax === -Infinity) {
    yMin = Infinity; yMax = -Infinity;
    for (const s of series) for (let i = 0; i < s.data.length; i++) {
      const v = s.data[i];
      if (v < yMin) yMin = v;
      if (v > yMax) yMax = v;
    }
    if (opts.hLine !== undefined) { yMax = Math.max(yMax, opts.hLine); yMin = Math.min(yMin, opts.hLine); }
    const m = (yMax - yMin) * 0.08 || 1;
    yMin -= m; yMax += m;
  }
  const style = getComputedStyle(canvas);
  const fg = style.color || '#888';
  ctx.strokeStyle = fg; ctx.fillStyle = fg;
  ctx.globalAlpha = 0.35; ctx.lineWidth = 1;
  ctx.strokeRect(padL, padT, iw, ih);
  ctx.globalAlpha = 1;
  ctx.font = `${11 * devicePixelRatio}px sans-serif`;
  ctx.textAlign = 'right';
  for (let i = 0; i <= 4; i++) {
    const v = yMin + ((yMax - yMin) * i) / 4;
    const y = padT + ih - (ih * i) / 4;
    ctx.fillText(v.toPrecision(3), padL - 5, y + 4);
    ctx.globalAlpha = 0.15;
    ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(padL + iw, y); ctx.stroke();
    ctx.globalAlpha = 1;
  }
  if (opts.yLabel) { ctx.textAlign = 'left'; ctx.fillText(opts.yLabel, padL, padT - 3); }

  const nMax = Math.max(...series.map(s => s.data.length));
  for (const s of series) {
    ctx.strokeStyle = s.color;
    ctx.lineWidth = 1.4 * devicePixelRatio;
    ctx.beginPath();
    const n = s.data.length;
    const step = Math.max(1, Math.floor(n / (iw / 2)));
    for (let i = 0; i < n; i += step) {
      const x = padL + (iw * i) / Math.max(1, nMax - 1);
      const y = padT + ih - (ih * (s.data[i] - yMin)) / (yMax - yMin);
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  if (opts.hLine !== undefined) {
    const y = padT + ih - (ih * (opts.hLine - yMin)) / (yMax - yMin);
    ctx.strokeStyle = '#e74c3c';
    ctx.setLineDash([6, 4]);
    ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(padL + iw, y); ctx.stroke();
    ctx.setLineDash([]);
  }
}

export function barChart(
  canvas: HTMLCanvasElement,
  values: ArrayLike<number>,
  labels: string[],
  opts: { color?: string; threshold?: number; maxItems?: number } = {},
) {
  const ctx = canvas.getContext('2d')!;
  const W = canvas.width = canvas.clientWidth * devicePixelRatio;
  const H = canvas.height = canvas.clientHeight * devicePixelRatio;
  ctx.clearRect(0, 0, W, H);
  const n = Math.min(values.length, opts.maxItems ?? values.length);
  if (n === 0) return;
  const padL = 90 * devicePixelRatio, padR = 50 * devicePixelRatio;
  const padT = 8 * devicePixelRatio, padB = 8 * devicePixelRatio;
  const iw = W - padL - padR, ih = H - padT - padB;
  const vMax = Math.max(...Array.from(values).slice(0, n), opts.threshold ?? 0) * 1.1 || 1;
  const bh = ih / n;
  const fg = getComputedStyle(canvas).color || '#888';
  ctx.font = `${10 * devicePixelRatio}px sans-serif`;
  for (let i = 0; i < n; i++) {
    const v = values[i];
    const over = opts.threshold !== undefined && v > opts.threshold;
    ctx.fillStyle = over ? '#e74c3c' : (opts.color ?? '#4a90d9');
    const bw = (iw * v) / vMax;
    const y = padT + i * bh;
    ctx.fillRect(padL, y + bh * 0.15, bw, bh * 0.7);
    ctx.fillStyle = fg;
    ctx.textAlign = 'right';
    ctx.fillText(labels[i] ?? String(i), padL - 4, y + bh * 0.65);
    ctx.textAlign = 'left';
    ctx.fillText(v.toFixed(3), padL + bw + 4, y + bh * 0.65);
  }
  if (opts.threshold !== undefined) {
    const x = padL + (iw * opts.threshold) / vMax;
    ctx.strokeStyle = '#e74c3c';
    ctx.setLineDash([5, 4]);
    ctx.beginPath(); ctx.moveTo(x, padT); ctx.lineTo(x, padT + ih); ctx.stroke();
    ctx.setLineDash([]);
  }
}
