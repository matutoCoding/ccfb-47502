import type { DamperModel } from '../types';

/** 内置阻尼器型号库 */
export const DAMPER_MODELS: DamperModel[] = [
  { id: 'none',   name: '不装阻尼器',        c: 0,     desc: '仅结构自身阻尼(约0.12%)' },
  { id: 'oil-s',  name: '油阻尼器 小型',      c: 10000, desc: 'c=10 kN·s/m, 常用于150m以下索' },
  { id: 'oil-m',  name: '油阻尼器 中型',      c: 30000, desc: 'c=30 kN·s/m, 中长索主流配置' },
  { id: 'oil-l',  name: '油阻尼器 大型',      c: 60000, desc: 'c=60 kN·s/m, 超长索/强风雨区' },
  { id: 'hdr',    name: '高阻尼橡胶阻尼器',   c: 20000, desc: 'c=20 kN·s/m, 兼有刚度, 免维护' },
  { id: 'custom', name: '自定义',            c: 30000, desc: '手动设定阻尼系数' },
];

/**
 * 粘性阻尼器对第 n 阶模态提供的阻尼比 (Pacheco/Fujino 通用曲线的小阻尼段):
 * 阻尼器距下锚点 a(沿索), 模态阻尼 C_n = c·sin²(nπa/L),
 * 模态质量 M_n = mL/2, 故 ζ_n = C_n / (2 M_n ω_n) = c·sin²(nπa/L) / (m L ω_n)。
 * 安装位置 a/L 越大、阻尼系数越大, 减振效果越强; a 通常受景观限制只能做到 1%~3% L。
 */
export function damperModalZeta(
  c: number, a: number, L: number, massPerM: number, omegaN: number, n: number,
): number {
  if (c <= 0 || a <= 0) return 0;
  const s = Math.sin((n * Math.PI * a) / L);
  return (c * s * s) / (massPerM * L * omegaN);
}

/** 安装高度(竖直)换算为沿索距离 */
export function heightToAlongCable(height: number, inclination: number): number {
  return height / Math.max(0.05, Math.sin(inclination));
}

/** 对数衰减率 δ = 2πζ, 用于衰减曲线展示 */
export function decayEnvelope(A0: number, zeta: number, omega: number, t: number): number {
  return A0 * Math.exp(-zeta * omega * t);
}
