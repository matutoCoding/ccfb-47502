import type { CableSpec, CableModalParams } from '../types';
import { N_MODES } from '../types';

/**
 * 拉索模态参数: 张紧弦模型 + Irvine 垂度修正(一阶面内)。
 * 长索垂度使面内一阶频率偏离 n/(2L)*sqrt(T/m), 用 Irvine 参数 λ² 修正。
 */
export function cableModalParams(c: CableSpec): CableModalParams {
  const g = 9.81;
  const m = c.massPerM;
  const T = c.tension;
  const L = c.length;
  const omega = new Float32Array(N_MODES);
  const base = Math.PI / L * Math.sqrt(T / m); // 一阶圆频率(张紧弦)
  // Irvine 垂度参数 λ² = (m g L cosθ / T)² * L / (T L_e / EA) 的简化形式
  // 这里用无量纲垂度 d = m g L / (8T) 估算, 倾角大时垂度影响小
  const sag = (m * g * L * Math.cos(c.inclination)) / T;
  const lambda2 = 64 * sag * sag; // 简化 λ²
  omega[0] = base * Math.sqrt(1 + lambda2 / (Math.PI * Math.PI) * 0.5);
  for (let n = 2; n <= N_MODES; n++) {
    omega[n - 1] = n * base; // 高阶模态受垂度影响小
  }
  return {
    omega,
    zetaStruct: 0.0012, // 斜拉索结构阻尼比典型值 0.05%~0.3%
    mass: m,
    length: L,
    inclination: c.inclination,
  };
}

/** 振型: φ_n(x) = sin(nπx/L) */
export function modeShape(n: number, s: number): number {
  return Math.sin(n * Math.PI * s);
}
