import { buildBridge, DEFAULT_BRIDGE, type BridgeGeometry } from '../bridge/model';
import { cableModalParams } from '../physics/cable';
import { generateWeather } from '../physics/weather';
import { DAMPER_MODELS } from '../physics/damper';
import { SimController } from '../sim/controller';
import type { CableModalParams, DamperConfig, WeatherSeries } from '../types';

/** 应用全局状态(单例) */
class AppState {
  bridge: BridgeGeometry = buildBridge(DEFAULT_BRIDGE);
  modal: CableModalParams[] = this.bridge.cables.map(cableModalParams);
  damper: DamperConfig = { modelId: 'oil-m', c: 30000, height: 2.5, enabled: true };
  weatherList: WeatherSeries[] = [generateWeather('内置示例: 风雨过程(10min)')];
  weatherIdx = 0;
  sim = new SimController();
  selectedCable = 0;
  ampScale = 20; // 三维振幅放大倍数
  private subs = new Set<() => void>();

  get weather(): WeatherSeries { return this.weatherList[this.weatherIdx]; }

  rebuildBridge() {
    this.modal = this.bridge.cables.map(cableModalParams);
    this.reinitSim();
    this.emit();
  }

  reinitSim() {
    this.sim.init(this.modal, this.weather);
    this.sim.setDamper(this.damper);
  }

  setDamperModel(modelId: string) {
    const m = DAMPER_MODELS.find(d => d.id === modelId);
    if (!m) return;
    this.damper.modelId = modelId;
    if (modelId !== 'custom') this.damper.c = m.c;
    this.damper.enabled = modelId !== 'none';
    this.sim.setDamper(this.damper);
    this.emit();
  }

  subscribe(l: () => void) { this.subs.add(l); return () => this.subs.delete(l); }
  emit() { this.subs.forEach(l => l()); }
}

export const state = new AppState();
