import type { WeatherSeries } from '../types';

/** 生成内置气象序列: 一场风雨过程(阵风+风向摆动+降雨峰) */
export function generateWeather(name: string, durationS = 600, dt = 1, seed = 7): WeatherSeries {
  const n = Math.floor(durationS / dt);
  const wind = new Float32Array(n);
  const dir = new Float32Array(n);
  const rain = new Float32Array(n);
  let rng = seed >>> 0;
  const rand = () => {
    rng ^= rng << 13; rng ^= rng >>> 17; rng ^= rng << 5; rng >>>= 0;
    return rng / 0xffffffff;
  };
  // 降雨过程: 两个雨峰
  for (let i = 0; i < n; i++) {
    const t = i * dt;
    const gust = 1.6 * Math.sin(t * 0.11) + 0.9 * Math.sin(t * 0.031 + 1.7) + (rand() - 0.5) * 1.4;
    // 风速在 8~16 m/s 区间穿越风雨激振敏感窗口
    wind[i] = Math.max(0, 11.5 + 3.2 * Math.sin(t * 0.008 + 0.5) + gust * 0.6);
    dir[i] = 82 + 14 * Math.sin(t * 0.005 + 2.0) + (rand() - 0.5) * 6; // 接近横桥向
    const r1 = 14 * Math.exp(-Math.pow((t - durationS * 0.35) / (durationS * 0.10), 2));
    const r2 = 9 * Math.exp(-Math.pow((t - durationS * 0.72) / (durationS * 0.07), 2));
    rain[i] = Math.max(0, r1 + r2 + (rand() - 0.5) * 1.2);
  }
  return { id: `gen-${seed}-${durationS}`, name, dt, n, wind, dir, rain };
}

/** 解析 CSV: 表头含 time/wind/dir/rain (顺序不限, 支持中文表头 时间/风速/风向/雨量) */
export function parseWeatherCSV(text: string, name: string): WeatherSeries {
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith('#'));
  if (lines.length < 3) throw new Error('CSV 行数不足');
  const head = lines[0].toLowerCase().split(/[,;\t]/).map(s => s.trim());
  const col = (keys: string[]) => head.findIndex(h => keys.some(k => h.includes(k)));
  const ciT = col(['time', '时间', 't']);
  const ciW = col(['wind', '风速']);
  const ciD = col(['dir', '风向']);
  const ciR = col(['rain', '雨']);
  if (ciW < 0) throw new Error('找不到风速列(wind/风速)');
  const rows: number[][] = [];
  for (let i = 1; i < lines.length; i++) {
    const v = lines[i].split(/[,;\t]/).map(Number);
    if (v.some(Number.isNaN)) continue;
    rows.push(v);
  }
  if (rows.length < 2) throw new Error('有效数据行不足');
  const n = rows.length;
  const dt = ciT >= 0 ? (rows[1][ciT] - rows[0][ciT]) : 1;
  const wind = new Float32Array(n), dir = new Float32Array(n), rain = new Float32Array(n);
  rows.forEach((r, i) => {
    wind[i] = r[ciW];
    dir[i] = ciD >= 0 ? r[ciD] : 90;
    rain[i] = ciR >= 0 ? r[ciR] : 0;
  });
  return { id: `csv-${Date.now()}`, name, dt: dt > 0 ? dt : 1, n, wind, dir, rain };
}
