import { state } from '../store/state';
import { db } from '../store/db';
import { BridgeScene } from '../three/scene';
import { SimController } from '../sim/controller';
import { el, fmt } from '../ui/dom';
import { lineChart } from '../ui/charts';
import type { SimFrame } from '../types';

/** 振动仿真页: 三维实时振型/振幅放大显示 + 水线 + 超限排名 + 保存结果 */
export function mountSimPage(root: HTMLElement): () => void {
  const sceneBox = el('div', { class: 'scene-box' });
  const scene = new BridgeScene(sceneBox);
  scene.buildBridge(state.bridge);
  scene.setHighlight(state.selectedCable);

  const timeLabel = el('b', {}, '0.0 s');
  const statusLabel = el('span', { class: 'hint' }, '就绪');
  const topList = el('div', { class: 'top-list' });
  const histCanvas = el('canvas', { class: 'chart' });
  const ampHist: number[] = [];
  const tHist: number[] = [];

  // 控制
  const startBtn = el('button', { class: 'primary' }, '▶ 开始');
  const pauseBtn = el('button', {}, '⏸ 暂停');
  const resetBtn = el('button', {}, '↺ 重置');
  const ffBtn = el('button', {}, '⏩ 快进60s');
  const scaleInput = el('input', { type: 'range', min: '1', max: '80', value: String(state.ampScale) });
  const scaleLabel = el('b', {}, `${state.ampScale}×`);
  const dampChk = el('input', { type: 'checkbox' });
  dampChk.checked = state.damper.enabled;

  startBtn.onclick = () => { state.sim.start(); statusLabel.textContent = '仿真中'; };
  pauseBtn.onclick = () => { state.sim.pause(); statusLabel.textContent = '已暂停'; };
  resetBtn.onclick = () => { state.sim.reset(); ampHist.length = 0; tHist.length = 0; statusLabel.textContent = '已重置'; };
  ffBtn.onclick = () => { state.sim.run(60); statusLabel.textContent = '已快进60s'; };
  scaleInput.oninput = () => {
    state.ampScale = Number(scaleInput.value);
    scaleLabel.textContent = `${state.ampScale}×`;
  };
  dampChk.onchange = () => {
    state.damper.enabled = dampChk.checked;
    state.sim.setDamper(state.damper);
  };

  const saveBtn = el('button', {}, '💾 保存本次结果');
  saveBtn.onclick = async () => {
    const f = state.sim.lastFrame;
    if (!f) { statusLabel.textContent = '尚无数据'; return; }
    await db.simrun.put({
      id: `run-${Date.now()}`,
      name: `${state.weather.name} / ${state.damper.enabled ? state.damper.modelId : '无阻尼器'}`,
      savedAt: Date.now(),
      damper: { ...state.damper },
      weatherName: state.weather.name,
      duration: f.t,
      maxAmp: f.maxAmp,
      domFreq: SimController.domFreqs(state.modal),
    });
    statusLabel.textContent = '已保存到本地库, 可在"监测对比"页查看';
  };

  let raining = false;
  const offFrame = state.sim.onFrame((f: SimFrame) => {
    timeLabel.textContent = `${f.t.toFixed(1)} s`;
    // 当前气象
    const wi = Math.min(state.weather.n - 1, Math.floor(f.t / state.weather.dt));
    raining = state.weather.rain[wi] > 0.3;
    // 振幅前5
    const idx = Array.from(f.amp.keys());
    idx.sort((a, b) => f.amp[b] - f.amp[a]);
    topList.replaceChildren(...idx.slice(0, 5).map(i =>
      el('div', { class: 'top-item' },
        el('span', {}, state.bridge.cables[i].name),
        el('b', { class: f.amp[i] > 0.3 ? 'bad' : '' }, `${fmt(f.amp[i], 3)} m`),
      ),
    ));
    // 选中索振幅历程
    const sel = state.selectedCable;
    ampHist.push(f.amp[sel]);
    tHist.push(f.t);
    if (ampHist.length > 600) { ampHist.shift(); tHist.shift(); }
    lineChart(histCanvas, [{ data: ampHist, color: '#ffb84a' }], { yLabel: `选中索振幅 m (${state.bridge.cables[sel]?.name ?? ''})`, hLine: 0.3 });
  });
  const offDone = state.sim.onDone(() => { statusLabel.textContent = '序列播完, 已停止'; });

  // 渲染循环: 用最新帧更新索形
  let raf = 0;
  function renderLoop() {
    raf = requestAnimationFrame(renderLoop);
    const f = state.sim.lastFrame;
    if (f) scene.updateCables(f.q, f.beta, state.ampScale, raining);
    else scene.updateCables(null, null, state.ampScale, false);
  }
  renderLoop();

  const offState = state.subscribe(() => {
    scene.buildBridge(state.bridge);
    scene.setHighlight(state.selectedCable);
  });

  root.replaceChildren(
    el('div', { class: 'page-split' },
      el('div', { class: 'panel side' },
        el('h3', {}, '仿真控制'),
        el('div', { class: 'row' }, startBtn, pauseBtn, resetBtn, ffBtn),
        el('div', { class: 'row' }, el('span', {}, '仿真时间'), timeLabel, statusLabel),
        el('div', { class: 'row' }, el('span', {}, '振幅放大'), scaleInput, scaleLabel),
        el('div', { class: 'row' }, dampChk, el('span', {}, `阻尼器(${state.damper.modelId})启用`)),
        el('div', { class: 'row' }, saveBtn),
        el('h4', {}, '实时振幅 Top 5'),
        topList,
        el('h4', {}, '选中索振幅历程'),
        histCanvas,
        el('p', { class: 'hint' }, '红线为 0.3m 报警阈值。风雨窗口内无阻尼器时振幅持续增长至极限环; 启用阻尼器后净阻尼转正, 振幅按 e^(−ζωt) 衰减。'),
      ),
      sceneBox,
    ),
  );

  return () => {
    cancelAnimationFrame(raf);
    offFrame(); offDone(); offState();
    scene.dispose();
  };
}
