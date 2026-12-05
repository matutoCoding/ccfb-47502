/** 全局共享类型 */

export interface BridgeParams {
  name: string;
  towerHeight: number;   // 塔高(桥面以上) m
  mainSpan: number;      // 主跨 m
  sideSpan: number;      // 边跨 m
  cablesPerSide: number; // 每塔每侧每索面索数
  planes: number;        // 索面数(双索面=2)
  deckWidth: number;     // 桥宽 m
  deckSpacing: number;   // 索在桥面锚点间距 m
  towerSpacingTop: number; // 塔上锚点竖向间距 m
  towerAnchorLow: number;  // 最低塔上锚点高度 m
}

export interface CableSpec {
  id: number;
  name: string;
  tower: number;   // 0=上游侧塔(左) 1=右塔
  plane: number;   // 0/1 索面
  side: number;    // 0=边跨 1=主跨
  index: number;   // 自塔向外编号
  // 几何: 上锚点(塔) a, 下锚点(梁) b, 单位 m
  ax: number; ay: number; az: number;
  bx: number; by: number; bz: number;
  length: number;        // 索长 m
  inclination: number;   // 与水平夹角 rad
  massPerM: number;      // kg/m
  diameter: number;      // m
  tension: number;       // 索力 N
}

export interface DamperConfig {
  modelId: string;     // 阻尼器型号
  c: number;           // 阻尼系数 N·s/m
  height: number;      // 安装高度(距梁面锚点的竖直高度) m
  enabled: boolean;    // 全局启用
}

export interface DamperModel {
  id: string; name: string; c: number; desc: string;
}

export interface WeatherSeries {
  id: string;
  name: string;
  dt: number;             // 采样间隔 s
  n: number;
  wind: Float32Array;     // 风速 m/s
  dir: Float32Array;      // 风向 deg, 0=顺桥向, 90=横桥向
  rain: Float32Array;     // 雨强 mm/h
}

export interface CableModalParams {
  omega: Float32Array;  // 各阶圆频率 rad/s (N_MODES)
  zetaStruct: number;   // 结构阻尼比
  mass: number;         // 单位长度质量
  length: number;
  inclination: number;
}

export interface SimFrame {
  t: number;
  q: Float32Array;      // 160*3 模态坐标 m
  beta: Float32Array;   // 160 水线角度 rad
  amp: Float32Array;    // 160 当前包络振幅 m
  maxAmp: Float32Array; // 160 历史最大振幅 m
}

export interface MonitorRecord {
  id: string;
  cableId: number;
  name: string;
  dt: number;
  acc: Float32Array;   // 加速度 m/s²
  importedAt: number;
  // 分析结果
  domFreq: number;     // 主频 Hz
  rmsAmp: number;      // 折算位移 RMS 振幅 m
  peakAmp: number;     // 折算峰值振幅 m
}

export interface SimRunRecord {
  id: string;
  name: string;
  savedAt: number;
  damper: DamperConfig;
  weatherName: string;
  duration: number;
  maxAmp: Float32Array;  // 每索最大振幅
  domFreq: Float32Array; // 每索主频 Hz
}

export const N_MODES = 3;
