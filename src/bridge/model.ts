import type { BridgeParams, CableSpec } from '../types';

/** 默认测试桥: 双塔双索面扇形布置, 主跨460m, 160根索 */
export const DEFAULT_BRIDGE: BridgeParams = {
  name: '澜江特大桥(虚拟)',
  towerHeight: 118,
  mainSpan: 460,
  sideSpan: 200,
  cablesPerSide: 20,
  planes: 2,
  deckWidth: 18,
  deckSpacing: 10,
  towerSpacingTop: 2.2,
  towerAnchorLow: 26,
};

export interface BridgeGeometry {
  params: BridgeParams;
  cables: CableSpec[];
  towerX: [number, number];       // 两塔 x 坐标
  deckX0: number; deckX1: number; // 桥面范围
  deckY: number;
}

export function buildBridge(p: BridgeParams): BridgeGeometry {
  const halfMain = p.mainSpan / 2;
  const towerX: [number, number] = [-halfMain, halfMain];
  const deckX0 = -halfMain - p.sideSpan;
  const deckX1 = halfMain + p.sideSpan;
  const deckY = 0;
  const halfW = p.deckWidth / 2;

  const cables: CableSpec[] = [];
  let id = 0;

  for (let tower = 0; tower < 2; tower++) {
    const tx = towerX[tower];
    for (let plane = 0; plane < p.planes; plane++) {
      const z = plane === 0 ? -halfW + 0.8 : halfW - 0.8;
      for (let side = 0; side < 2; side++) {
        // side 0=边跨(向外), 1=主跨(向跨中)
        const dirSign = side === 0 ? (tower === 0 ? -1 : 1) : (tower === 0 ? 1 : -1);
        for (let i = 0; i < p.cablesPerSide; i++) {
          const idx = i + 1;
          // 梁上锚点: 自塔根向外
          const bx = tx + dirSign * (8 + idx * p.deckSpacing);
          if (bx < deckX0 + 2 || bx > deckX1 - 2) continue;
          // 塔上锚点: 扇形, 最长索锚塔顶附近
          const ay = p.towerAnchorLow +
            (p.towerHeight - p.towerAnchorLow - 4) * (idx / p.cablesPerSide) +
            (idx % 3) * p.towerSpacingTop * 0.3;
          const ax = tx + dirSign * Math.min(2.5, idx * 0.06); // 塔柱微偏
          const az = z * 0.35; // 塔处两索面收拢
          const dx = bx - ax, dy = deckY + 1.2 - ay, dz = z - az;
          const length = Math.sqrt(dx * dx + dy * dy + dz * dz);
          const inclination = Math.atan2(Math.abs(dy), Math.abs(dx));
          // 单位长度质量与直径随索长增大(更长索需要更大截面)
          const diameter = 0.11 + 0.00035 * length;
          const massPerM = 42 + 0.09 * length;
          // 索力: 由目标基频反推, 长索基频约0.45~0.6Hz, 短索1.5~2.5Hz
          const f1target = Math.min(2.4, Math.max(0.42, 118 / length));
          const tension = massPerM * Math.pow(2 * length * f1target, 2);
          const sideName = side === 0 ? '边' : '主';
          cables.push({
            id: id++,
            name: `${tower === 0 ? '西' : '东'}塔${plane === 0 ? '北' : '南'}${sideName}${idx}`,
            tower, plane, side, index: idx,
            ax, ay, az, bx, by: deckY + 1.2, bz: z,
            length, inclination, massPerM, diameter, tension,
          });
        }
      }
    }
  }
  return { params: p, cables, towerX, deckX0, deckX1, deckY };
}
