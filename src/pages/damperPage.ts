import { state } from '../store/state';
import { DAMPER_MODELS, damperModalZeta, heightToAlongCable, decayEnvelope } from '../physics/damper';
import { el, fmt } from '../ui/dom';
import { lineChart, barChart } from '../ui/charts';
import { N_MODES } from '../types';

/** 阻尼器页: 型号/安装高度调节, 模态阻尼比计算, 振幅衰减曲线对比 */
export function mountDamperPage(root: HTMLElement): () => void {
  const d = state.damper;

  const modelSel = el('select', {},
    ...DAMPER_MODELS.map(m => el('option', { value: m.id, ...(m.id === d.modelId ? { selected: '' } : {}) }, m.name)),
  ) as HTMLSelectElement;
  const cInput = el('input', { type: 'number', value: String(d.c), step: '500', min: '0' });
  const hInput = el('input', { type: 'range', min: '0.5', max: '8', step: '0.1', value: String(d.height) });
  const hLabel = el('b', {}, `${fmt(d.height, 1)} m`);
  const enableChk = el('input', { type: 'checkbox' });
  enableChk.checked = d.enabled;

  const cableSel = el('select', {},
    ...state.bridge.cables.map((c, i) =>
      el('option', { value: String(i), ...(i === state.selectedCable ? { selected: '' } : {}) }, c.name)),
  ) as HTMLSelectElement;

  const zetaCanvas = el('canvas', { class: 'chart' });
  const decayCanvas = el('canvas', { class: 'chart' });
  const summary = el('div', { class: 'stats' });

  function apply() {
    d.modelId = modelSel.value;
    if (modelSel.value !== 'custom') {
      const m = DAMPER_MODELS.find(x => x.id === modelSel.value)!;
      d.c = m.c;
      cInput.value = String(m.c);
    } else {
      d.c = Number(cInput.value) || 0;
    }
    d.height = Number(hInput.value);
    d.enabled = enableChk.checked && modelSel.value !== 'none';
    hLabel.textContent = `${fmt(d.height, 1)} m`;
    state.sim.setDamper(d);
    state.emit();
    draw();
  }

  function draw() {
    const ci = Number(cableSel.value);
    state.selectedCable = ci;
    const cable = state.bridge.cables[ci];
    const mp = state.modal[ci];
    const a = heightToAlongCable(d.height, cable.inclination);

    // 各阶模态阻尼比
    const zetas: number[] = [];
    const labels: string[] = [];
    for (let n = 1; n <= N_MODES; n++) {
      const z = d.enabled ? damperModalZeta(d.c, a, cable.length, cable.massPerM, mp.omega[n - 1], n) : 0;
      zetas.push((z + mp.zetaStruct) * 100);
      labels.push(`${n}阶`);
    }
    barChart(zetaCanvas, zetas, labels, { color: '#4a90d9' });

    // 衰减曲线: 有/无阻尼器, 一阶模态, 初始振幅 0.3m
    const T = 60, NPT = 300;
    const withD: number[] = [], withoutD: number[] = [];
    const z1 = d.enabled ? damperModalZeta(d.c, a, cable.length, cable.massPerM, mp.omega[0], 1) : 0;
    for (let i = 0; i < NPT; i++) {
      const t = (T * i) / NPT;
      withD.push(decayEnvelope(0.3, mp.zetaStruct + z1, mp.omega[0], t));
      withoutD.push(decayEnvelope(0.3, mp.zetaStruct, mp.omega[0], t));
    }
    lineChart(decayCanvas, [
      { data: withoutD, color: '#e74c3c', label: '无阻尼器' },
      { data: withD, color: '#2ecc71', label: '有阻尼器' },
    ], { yLabel: '振幅 m (0~60s)', yMin: 0, hLine: 0.05 });

    const logDec = 2 * Math.PI * (mp.zetaStruct + z1);
    summary.replaceChildren(
      stat('选中索', cable.name),
      stat('沿索安装距离', `${fmt(a, 2)} m (L=${fmt(cable.length, 1)}m, a/L=${fmt(a / cable.length * 100, 2)}%)`),
      stat('一阶附加阻尼比', `${fmt(z1 * 100, 3)} %`),
      stat('总阻尼比/对数衰减率', `${fmt((mp.zetaStruct + z1) * 100, 3)} % / ${fmt(logDec, 4)}`),
      stat('振幅降至10%时间', z1 + mp.zetaStruct > 0 ? `${fmt(Math.log(10) / ((mp.zetaStruct + z1) * mp.omega[0]), 1)} s` : '∞'),
    );
  }

  function stat(k: string, v: string) {
    return el('div', { class: 'stat' }, el('span', { class: 'k' }, k), el('b', {}, v));
  }

  modelSel.onchange = apply;
  cInput.onchange = () => { modelSel.value = 'custom'; apply(); };
  hInput.oninput = apply;
  enableChk.onchange = apply;
  cableSel.onchange = draw;
  draw();
  const ro = new ResizeObserver(draw);
  ro.observe(zetaCanvas);

  root.replaceChildren(
    el('div', { class: 'page-split' },
      el('div', { class: 'panel side' },
        el('h3', {}, '阻尼器配置'),
        el('label', { class: 'field' }, el('span', {}, '型号'), modelSel),
        el('label', { class: 'field' }, el('span', {}, '阻尼系数 c (N·s/m)'), cInput),
        el('label', { class: 'field' }, el('span', {}, '安装高度(距梁面)'), hInput, hLabel),
        el('label', { class: 'row' }, enableChk, el('span', {}, '全局启用(作用于全部160根索)')),
        el('label', { class: 'field' }, el('span', {}, '查看索'), cableSel),
        summary,
        el('p', { class: 'hint' }, '绿线=装阻尼器, 红线=不装。阻尼比 ζₙ=c·sin²(nπa/L)/(mLωₙ); 安装越高(a/L越大)效果越强, 但受景观与空间限制一般 a/L≤3%。'),
      ),
      el('div', { class: 'panel grow' },
        el('h3', {}, '各阶模态总阻尼比 (%)'),
        zetaCanvas,
        el('h3', {}, '一阶振幅衰减对比 (初始0.3m)'),
        decayCanvas,
      ),
    ),
  );
  return () => ro.disconnect();
}
