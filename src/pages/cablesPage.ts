import { state } from '../store/state';
import { cableModalParams } from '../physics/cable';
import { el, fmt } from '../ui/dom';

/** 拉索页: 160 根索台账, 长度/索力/倾角可编辑 */
export function mountCablesPage(root: HTMLElement): () => void {
  const filter = el('input', { placeholder: '搜索索名…', class: 'search' });
  const tbody = el('tbody');
  const info = el('div', { class: 'hint' });

  function render() {
    const q = filter.value.trim();
    tbody.replaceChildren();
    let shown = 0;
    state.bridge.cables.forEach((c, i) => {
      if (q && !c.name.includes(q)) return;
      shown++;
      const m = state.modal[i];
      const f1 = m.omega[0] / (2 * Math.PI);
      const tr = el('tr', { class: i === state.selectedCable ? 'sel' : '' },
        el('td', {}, c.name),
        numCell(c.length, 1, v => { c.length = v; recalc(i); }),
        numCell(c.tension / 1e6, 2, v => { c.tension = v * 1e6; recalc(i); }, 'MN'),
        numCell(c.inclination * 180 / Math.PI, 1, v => { c.inclination = v * Math.PI / 180; recalc(i); }, '°'),
        el('td', {}, fmt(c.massPerM, 1)),
        el('td', {}, fmt(f1, 3)),
      );
      tr.onclick = () => { state.selectedCable = i; render(); };
      tbody.append(tr);
    });
    info.textContent = `共 ${state.bridge.cables.length} 根, 显示 ${shown} 根。点击行选中(三维与阻尼器页联动); 修改参数后自动重算模态。`;
  }

  function numCell(v: number, digits: number, onSet: (v: number) => void, unit = '') {
    const input = el('input', { type: 'number', value: fmt(v, digits), step: 'any' });
    input.onchange = () => {
      const nv = Number(input.value);
      if (Number.isFinite(nv) && nv > 0) onSet(nv);
    };
    return el('td', {}, input, unit ? el('span', { class: 'unit' }, unit) : '');
  }

  function recalc(i: number) {
    state.modal[i] = cableModalParams(state.bridge.cables[i]);
    state.reinitSim();
  }

  filter.oninput = render;
  render();

  root.replaceChildren(
    el('div', { class: 'panel' },
      el('h3', {}, '拉索台账'),
      filter,
      el('div', { class: 'table-wrap' },
        el('table', {},
          el('thead', {}, el('tr', {},
            el('th', {}, '索号'), el('th', {}, '长度 m'), el('th', {}, '索力 MN'),
            el('th', {}, '倾角 °'), el('th', {}, '线密度 kg/m'), el('th', {}, '基频 Hz'),
          )),
          tbody,
        ),
      ),
      info,
    ),
  );
  return () => {};
}
