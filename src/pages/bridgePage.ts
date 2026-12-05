import { state } from '../store/state';
import { buildBridge } from '../bridge/model';
import { el, fmt } from '../ui/dom';
import { BridgeScene } from '../three/scene';
import type { BridgeParams } from '../types';

/** 桥梁页: 塔高/跨径/索面布置参数化建模 + 三维预览 */
export function mountBridgePage(root: HTMLElement): () => void {
  const p = { ...state.bridge.params };

  const stats = el('div', { class: 'stats' });
  const preview = el('div', { class: 'scene-box' });
  const scene = new BridgeScene(preview);
  scene.buildBridge(state.bridge);

  function refreshStats() {
    const g = state.bridge;
    const lens = g.cables.map(c => c.length);
    stats.replaceChildren(
      stat('拉索总数', `${g.cables.length} 根`),
      stat('最长索', `${fmt(Math.max(...lens), 1)} m`),
      stat('最短索', `${fmt(Math.min(...lens), 1)} m`),
      stat('基频范围', `${fmt(Math.min(...state.modal.map(m => m.omega[0] / 2 / Math.PI)), 2)} ~ ${fmt(Math.max(...state.modal.map(m => m.omega[0] / 2 / Math.PI)), 2)} Hz`),
    );
    scene.buildBridge(g);
  }

  function stat(k: string, v: string) {
    return el('div', { class: 'stat' }, el('span', { class: 'k' }, k), el('b', {}, v));
  }

  function numField(label: string, key: keyof BridgeParams, min: number, max: number, step = 1) {
    const input = el('input', { type: 'number', value: String(p[key]), min, max, step });
    input.onchange = () => {
      (p as any)[key] = Number(input.value);
    };
    return el('label', { class: 'field' }, el('span', {}, label), input);
  }

  const applyBtn = el('button', { class: 'primary' }, '重新建模');
  applyBtn.onclick = () => {
    // 保持 160 根: 每塔每侧每面 = cablesPerSide, 总索数 = 2塔×2面×2侧×n
    state.bridge = buildBridge(p);
    state.selectedCable = 0;
    state.rebuildBridge();
    refreshStats();
  };

  const form = el('div', { class: 'panel form' },
    el('h3', {}, '桥梁参数'),
    numField('塔高 (m)', 'towerHeight', 60, 250),
    numField('主跨 (m)', 'mainSpan', 200, 1000, 10),
    numField('边跨 (m)', 'sideSpan', 100, 500, 10),
    numField('每塔每侧索数', 'cablesPerSide', 8, 30),
    numField('索面数', 'planes', 1, 2),
    numField('桥面宽 (m)', 'deckWidth', 10, 40),
    numField('梁上索距 (m)', 'deckSpacing', 6, 20),
    applyBtn,
    el('p', { class: 'hint' }, `当前总索数 = 2塔 × ${p.planes}面 × 2侧 × ${p.cablesPerSide} = ${2 * p.planes * 2 * p.cablesPerSide} 根`),
  );

  refreshStats();
  root.replaceChildren(
    el('div', { class: 'page-split' },
      el('div', {}, form, stats),
      preview,
    ),
  );
  return () => scene.dispose();
}
