import { state } from '../store/state';
import { db } from '../store/db';
import { generateWeather, parseWeatherCSV } from '../physics/weather';
import { lineChart } from '../ui/charts';
import { el } from '../ui/dom';
import type { WeatherSeries } from '../types';

/** 气象页: 风速/风向/雨量序列的生成、导入、存储与可视化 */
export function mountWeatherPage(root: HTMLElement): () => void {
  const listBox = el('div', { class: 'list' });
  const canvas = el('canvas', { class: 'chart tall' });
  const detail = el('div', { class: 'hint' });

  async function refreshList() {
    const saved: WeatherSeries[] = await db.weather.list();
    listBox.replaceChildren();
    state.weatherList.forEach((w, i) => {
      const row = el('div', { class: `list-item ${i === state.weatherIdx ? 'sel' : ''}` },
        el('span', {}, `${w.name} (${w.n}点, dt=${w.dt}s)`),
        el('span', { class: 'row-actions' },
          btn('设为当前', () => { state.weatherIdx = i; state.reinitSim(); refreshList(); draw(); }),
          btn('存库', async () => { await db.weather.put(w); refreshList(); }),
        ),
      );
      row.onclick = () => { state.weatherIdx = i; state.reinitSim(); refreshList(); draw(); };
      listBox.append(row);
    });
    if (saved.length) {
      listBox.append(el('h4', {}, '已存库序列'));
      saved.forEach(w => {
        const row = el('div', { class: 'list-item' },
          el('span', {}, w.name),
          el('span', { class: 'row-actions' },
            btn('载入', () => { state.weatherList.push(w); state.weatherIdx = state.weatherList.length - 1; state.reinitSim(); refreshList(); draw(); }),
            btn('删除', async () => { await db.weather.del(w.id); refreshList(); }),
          ),
        );
        listBox.append(row);
      });
    }
  }

  function btn(t: string, fn: (e: Event) => void) {
    const b = el('button', { class: 'mini' }, t);
    b.onclick = e => { e.stopPropagation(); fn(e); };
    return b;
  }

  function draw() {
    const w = state.weather;
    lineChart(canvas, [
      { data: w.wind, color: '#4a90d9', label: '风速' },
      { data: w.rain, color: '#37b' },
      { data: w.dir.map(d => d / 10) as any, color: '#999' },
    ], { yLabel: '风速m/s / 雨量mm/h / 风向÷10' });
    const uMax = Math.max(...w.wind), rMax = Math.max(...w.rain);
    detail.textContent = `${w.name}: 时长 ${(w.n * w.dt).toFixed(0)}s, 最大风速 ${uMax.toFixed(1)} m/s, 最大雨强 ${rMax.toFixed(1)} mm/h。风雨激振敏感窗口约 8~16 m/s 且降雨>0.5mm/h。`;
  }

  // 生成新序列
  const durInput = el('input', { type: 'number', value: '600', min: '60', step: '60' });
  const genBtn = el('button', {}, '生成示例风雨过程');
  genBtn.onclick = () => {
    const w = generateWeather(`生成序列 ${state.weatherList.length + 1}`, Number(durInput.value) || 600, 1, Date.now() % 100000);
    state.weatherList.push(w);
    state.weatherIdx = state.weatherList.length - 1;
    state.reinitSim();
    refreshList(); draw();
  };

  // 导入 CSV
  const file = el('input', { type: 'file', accept: '.csv,.txt' });
  file.onchange = async () => {
    const f = file.files?.[0];
    if (!f) return;
    try {
      const w = parseWeatherCSV(await f.text(), f.name);
      state.weatherList.push(w);
      state.weatherIdx = state.weatherList.length - 1;
      state.reinitSim();
      refreshList(); draw();
    } catch (err: any) {
      detail.textContent = `导入失败: ${err.message}`;
    }
  };

  refreshList().then(draw);
  const ro = new ResizeObserver(draw);
  ro.observe(canvas);

  root.replaceChildren(
    el('div', { class: 'page-split' },
      el('div', { class: 'panel' },
        el('h3', {}, '气象序列'),
        el('div', { class: 'row' }, el('span', {}, '时长(s)'), durInput, genBtn),
        el('div', { class: 'row' }, el('span', {}, '导入CSV(时间,风速,风向,雨量)'), file),
        listBox,
      ),
      el('div', { class: 'panel grow' },
        el('h3', {}, '当前序列预览'),
        canvas,
        detail,
      ),
    ),
  );
  return () => ro.disconnect();
}
