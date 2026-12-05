import { state } from '../store/state';
import { db } from '../store/db';
import { analyzeAccel, parseAccelCSV } from '../physics/fft';
import { SimController } from '../sim/controller';
import { el, fmt } from '../ui/dom';
import { lineChart, barChart } from '../ui/charts';
import type { MonitorRecord, SimRunRecord } from '../types';

/** 监测对比页: 加速度计数据导入/分析/存库, 与仿真结果对比, 振幅超限排名 */
export function mountMonitorPage(root: HTMLElement): () => void {
  const listBox = el('div', { class: 'list' });
  const cmpBox = el('div', { class: 'table-wrap' });
  const rankCanvas = el('canvas', { class: 'chart tall' });
  const specCanvas = el('canvas', { class: 'chart' });
  const hint = el('div', { class: 'hint' });
  const thresholdInput = el('input', { type: 'number', value: '0.30', step: '0.05', style: 'width:5em' });
  const srcSel = el('select', {},
    el('option', { value: 'sim' }, '仿真最大振幅'),
    el('option', { value: 'mon' }, '监测峰值振幅'),
  ) as HTMLSelectElement;

  let monitors: MonitorRecord[] = [];
  let simruns: SimRunRecord[] = [];

  function btn(t: string, fn: (e: Event) => void) {
    const b = el('button', { class: 'mini' }, t);
    b.onclick = e => { e.stopPropagation(); fn(e); };
    return b;
  }

  async function reload() {
    monitors = await db.monitor.list();
    simruns = await db.simrun.list();
    drawList(); drawCompare(); drawRank();
  }

  function drawList() {
    listBox.replaceChildren();
    if (!monitors.length) listBox.append(el('p', { class: 'hint' }, '暂无监测数据, 请导入加速度CSV。'));
    monitors.forEach(m => {
      const c = state.bridge.cables[m.cableId];
      const row = el('div', { class: 'list-item' },
        el('span', {}, `${m.name} → ${c?.name ?? `#${m.cableId}`} | 主频 ${fmt(m.domFreq, 3)}Hz | 峰值 ${fmt(m.peakAmp, 3)}m`),
        el('span', { class: 'row-actions' },
          btn('频谱', () => drawSpectrum(m)),
          btn('删除', async () => { await db.monitor.del(m.id); reload(); }),
        ),
      );
      listBox.append(row);
    });
  }

  function drawSpectrum(m: MonitorRecord) {
    const a = analyzeAccel(m.acc, m.dt);
    lineChart(specCanvas, [{ data: a.spectrum, color: '#4a90d9' }], { yLabel: `位移谱 m (${m.name})` });
  }

  function drawCompare() {
    const run = simruns[simruns.length - 1];
    if (!run) { cmpBox.replaceChildren(el('p', { class: 'hint' }, '尚无仿真结果, 请先在"振动仿真"页保存。')); return; }
    const simFreq = run.domFreq;
    const rows = monitors.map(m => {
      const i = m.cableId;
      const dF = simFreq[i] > 0 ? (m.domFreq - simFreq[i]) / simFreq[i] * 100 : 0;
      const dA = run.maxAmp[i] > 0.01 ? (m.peakAmp - run.maxAmp[i]) / run.maxAmp[i] * 100 : NaN;
      return { m, i, dF, dA };
    });
    cmpBox.replaceChildren(
      el('table', {},
        el('thead', {}, el('tr', {},
          el('th', {}, '索'), el('th', {}, '监测主频Hz'), el('th', {}, '仿真基频Hz'), el('th', {}, '频率偏差%'),
          el('th', {}, '监测峰值m'), el('th', {}, '仿真最大m'), el('th', {}, '振幅偏差%'),
        )),
        el('tbody', {},
          ...rows.map(r => el('tr', {},
            el('td', {}, state.bridge.cables[r.i]?.name ?? `#${r.i}`),
            el('td', {}, fmt(r.m.domFreq, 3)),
            el('td', {}, fmt(simFreq[r.i] ?? 0, 3)),
            el('td', { class: Math.abs(r.dF) > 15 ? 'bad' : '' }, fmt(r.dF, 1)),
            el('td', {}, fmt(r.m.peakAmp, 3)),
            el('td', {}, fmt(run.maxAmp[r.i] ?? 0, 3)),
            el('td', { class: Number.isFinite(r.dA) && Math.abs(r.dA) > 50 ? 'bad' : '' }, Number.isFinite(r.dA) ? fmt(r.dA, 0) : '—'),
          )),
        ),
      ),
      el('p', { class: 'hint' }, `对比基准: ${run.name} (${new Date(run.savedAt).toLocaleString()})`),
    );
  }

  function drawRank() {
    const th = Number(thresholdInput.value) || 0.3;
    let vals: number[] = [];
    if (srcSel.value === 'sim') {
      const run = simruns[simruns.length - 1];
      const f = state.sim.lastFrame;
      const src = run ? run.maxAmp : f?.maxAmp;
      vals = src ? Array.from(src) : [];
    } else {
      vals = state.bridge.cables.map((_, i) => {
        const ms = monitors.filter(m => m.cableId === i);
        return ms.length ? Math.max(...ms.map(m => m.peakAmp)) : 0;
      });
    }
    const order = vals.map((v, i) => [v, i] as const).sort((a, b) => b[0] - a[0]).slice(0, 20);
    barChart(
      rankCanvas,
      order.map(([v]) => v),
      order.map(([, i]) => state.bridge.cables[i]?.name ?? `#${i}`),
      { threshold: th },
    );
    const nOver = vals.filter(v => v > th).length;
    hint.textContent = `阈值 ${th} m, 超限 ${nOver} / ${vals.length} 根 (显示前20)。`;
  }

  // 导入
  const cableSel = el('select', {},
    ...state.bridge.cables.map((c, i) => el('option', { value: String(i) }, c.name)),
  ) as HTMLSelectElement;
  const file = el('input', { type: 'file', accept: '.csv,.txt' });
  const importBtn = el('button', { class: 'primary' }, '导入并分析');
  importBtn.onclick = async () => {
    const f = file.files?.[0];
    if (!f) { hint.textContent = '请选择CSV文件 (time,acc 两列或单列acc)'; return; }
    try {
      const { dt, acc } = parseAccelCSV(await f.text());
      const a = analyzeAccel(acc, dt);
      const rec: MonitorRecord = {
        id: `mon-${Date.now()}`,
        cableId: Number(cableSel.value),
        name: f.name,
        dt, acc,
        importedAt: Date.now(),
        domFreq: a.domFreq, rmsAmp: a.rmsAmp, peakAmp: a.peakAmp,
      };
      await db.monitor.put(rec);
      await reload();
      drawSpectrum(rec);
    } catch (err: any) {
      hint.textContent = `导入失败: ${err.message}`;
    }
  };

  thresholdInput.onchange = drawRank;
  srcSel.onchange = drawRank;
  reload();
  const ro = new ResizeObserver(() => { drawRank(); });
  ro.observe(rankCanvas);

  root.replaceChildren(
    el('div', { class: 'page-split' },
      el('div', { class: 'panel side' },
        el('h3', {}, '加速度数据导入'),
        el('label', { class: 'field' }, el('span', {}, '对应索'), cableSel),
        el('div', { class: 'row' }, file, importBtn),
        el('h4', {}, '已存监测记录'),
        listBox,
        specCanvas,
      ),
      el('div', { class: 'panel grow' },
        el('h3', {}, '监测 vs 仿真对比'),
        cmpBox,
        el('h3', {}, '振幅超限排名'),
        el('div', { class: 'row' },
          el('span', {}, '数据源'), srcSel,
          el('span', {}, '阈值(m)'), thresholdInput,
        ),
        rankCanvas,
        hint,
      ),
    ),
  );
  return () => ro.disconnect();
}
