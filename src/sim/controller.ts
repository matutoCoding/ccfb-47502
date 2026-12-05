import type { SimFrame, WeatherSeries, DamperConfig, CableModalParams } from '../types';
import { N_MODES } from '../types';

/** 主线程侧的仿真控制器: 持有 worker, 分发帧 */
export class SimController {
  private worker: Worker;
  private listeners = new Set<(f: SimFrame) => void>();
  private doneListeners = new Set<() => void>();
  lastFrame: SimFrame | null = null;
  running = false;

  constructor() {
    this.worker = new Worker(new URL('../workers/sim.worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (e) => {
      const d = e.data;
      if (d.type === 'frame') {
        const f: SimFrame = {
          t: d.t,
          q: new Float32Array(d.q),
          beta: new Float32Array(d.beta),
          amp: new Float32Array(d.amp),
          maxAmp: new Float32Array(d.maxAmp),
        };
        this.lastFrame = f;
        this.listeners.forEach(l => l(f));
      } else if (d.type === 'done') {
        this.running = false;
        this.doneListeners.forEach(l => l());
      }
    };
  }

  init(params: CableModalParams[], weather: WeatherSeries, dt = 0.02) {
    this.worker.postMessage({
      type: 'init',
      cables: params.map(p => ({
        omega: Array.from(p.omega),
        zetaStruct: p.zetaStruct,
        mass: p.mass, length: p.length, inclination: p.inclination,
      })),
      dt,
      weather: {
        dt: weather.dt, n: weather.n,
        wind: weather.wind.slice(), dir: weather.dir.slice(), rain: weather.rain.slice(),
      },
    });
    this.running = false;
  }

  setDamper(d: DamperConfig) {
    this.worker.postMessage({ type: 'damper', c: d.c, height: d.height, enabled: d.enabled });
  }

  start() { this.worker.postMessage({ type: 'start' }); this.running = true; }
  pause() { this.worker.postMessage({ type: 'pause' }); this.running = false; }
  reset() { this.worker.postMessage({ type: 'reset' }); this.running = false; }
  /** 快进: 同步推进 seconds 秒仿真 */
  run(seconds: number) { this.worker.postMessage({ type: 'run', seconds }); }

  onFrame(l: (f: SimFrame) => void) { this.listeners.add(l); return () => this.listeners.delete(l); }
  onDone(l: () => void) { this.doneListeners.add(l); return () => this.doneListeners.delete(l); }

  /** 每索主导频率 Hz (一阶) */
  static domFreqs(params: CableModalParams[]): Float32Array {
    const out = new Float32Array(params.length);
    params.forEach((p, i) => { out[i] = p.omega[0] / (2 * Math.PI); });
    return out;
  }
}

export { N_MODES };
