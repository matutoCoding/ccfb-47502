import './style.css';
import { state } from './store/state';
import { mountBridgePage } from './pages/bridgePage';
import { mountCablesPage } from './pages/cablesPage';
import { mountWeatherPage } from './pages/weatherPage';
import { mountSimPage } from './pages/simPage';
import { mountDamperPage } from './pages/damperPage';
import { mountMonitorPage } from './pages/monitorPage';

const PAGES: Record<string, { title: string; mount: (r: HTMLElement) => () => void }> = {
  bridge: { title: '桥梁', mount: mountBridgePage },
  cables: { title: '拉索', mount: mountCablesPage },
  weather: { title: '气象', mount: mountWeatherPage },
  sim: { title: '振动仿真', mount: mountSimPage },
  damper: { title: '阻尼器', mount: mountDamperPage },
  monitor: { title: '监测对比', mount: mountMonitorPage },
};

const app = document.getElementById('app')!;
const nav = document.createElement('nav');
nav.innerHTML = `<span class="logo">🌉 斜拉索振动与阻尼器评估</span>` +
  Object.entries(PAGES).map(([k, p]) => `<a href="#/${k}" data-route="${k}">${p.title}</a>`).join('');
const main = document.createElement('main');
app.append(nav, main);

let unmount: (() => void) | null = null;

function route() {
  const key = location.hash.replace(/^#\//, '') || 'bridge';
  const page = PAGES[key] ?? PAGES.bridge;
  nav.querySelectorAll('a').forEach(a =>
    a.classList.toggle('active', (a as HTMLAnchorElement).dataset.route === (PAGES[key] ? key : 'bridge')));
  if (unmount) unmount();
  unmount = page.mount(main);
}

window.addEventListener('hashchange', route);

// 初始化仿真(默认气象序列)
state.reinitSim();
route();
