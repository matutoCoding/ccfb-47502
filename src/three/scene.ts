import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { BridgeGeometry } from '../bridge/model';
import { N_MODES } from '../types';

const SEGS = 24; // 每根索分段数

export class BridgeScene {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  private cableLines!: THREE.LineSegments;
  private cablePos!: Float32Array;
  private cableRest!: Float32Array;   // 每顶点静形 xyz
  private cableS!: Float32Array;      // 每顶点沿索参数 s∈[0,1]
  private cablePerp!: Float32Array;   // 每顶点面外单位向量 xyz
  private cableOfCable!: Uint16Array; // 每顶点所属索
  private rivulets!: THREE.InstancedMesh;
  private bridge!: BridgeGeometry;
  private colors!: Float32Array;
  private highlightId = -1;
  private disposed = false;

  constructor(private container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0e1620);
    this.scene.fog = new THREE.Fog(0x0e1620, 600, 2200);

    this.camera = new THREE.PerspectiveCamera(50, container.clientWidth / container.clientHeight, 0.5, 5000);
    this.camera.position.set(-320, 160, 420);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(0, 40, 0);
    this.controls.enableDamping = true;

    const hemi = new THREE.HemisphereLight(0xbfd4e6, 0x1a2430, 1.1);
    const sun = new THREE.DirectionalLight(0xfff2dd, 1.6);
    sun.position.set(300, 500, 200);
    this.scene.add(hemi, sun);

    this.resizeObs = new ResizeObserver(() => this.onResize());
    this.resizeObs.observe(container);
    this.animate = this.animate.bind(this);
    requestAnimationFrame(this.animate);
  }

  private resizeObs: ResizeObserver;

  private onResize() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    if (!w || !h) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  buildBridge(g: BridgeGeometry) {
    this.bridge = g;
    // 清旧场景(保留灯光)
    const keep = this.scene.children.filter(o => (o as THREE.Light).isLight);
    this.scene.clear();
    keep.forEach(o => this.scene.add(o));

    const p = g.params;
    const deckLen = g.deckX1 - g.deckX0;
    const deckMat = new THREE.MeshStandardMaterial({ color: 0x5a6672, roughness: 0.85 });
    const deck = new THREE.Mesh(new THREE.BoxGeometry(deckLen, 3, p.deckWidth), deckMat);
    deck.position.set((g.deckX0 + g.deckX1) / 2, g.deckY - 1.5, 0);
    this.scene.add(deck);

    // 水面
    const water = new THREE.Mesh(
      new THREE.PlaneGeometry(4000, 1600),
      new THREE.MeshStandardMaterial({ color: 0x14324a, roughness: 0.4, metalness: 0.3 }),
    );
    water.rotation.x = -Math.PI / 2;
    water.position.y = -28;
    this.scene.add(water);

    // 塔: 门式, 双腿+横梁
    const towerMat = new THREE.MeshStandardMaterial({ color: 0x8b97a3, roughness: 0.7 });
    for (const tx of g.towerX) {
      for (const zs of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(5, p.towerHeight + 34, 4), towerMat);
        leg.position.set(tx, g.deckY + (p.towerHeight + 34) / 2 - 30, zs * p.deckWidth * 0.35);
        this.scene.add(leg);
      }
      for (const hy of [p.towerAnchorLow - 6, p.towerHeight - 8]) {
        const beam = new THREE.Mesh(new THREE.BoxGeometry(6, 4, p.deckWidth * 0.75), towerMat);
        beam.position.set(tx, hy, 0);
        this.scene.add(beam);
      }
    }

    this.buildCables(g);
  }

  private buildCables(g: BridgeGeometry) {
    const NC = g.cables.length;
    const nV = NC * SEGS * 2;
    this.cablePos = new Float32Array(nV * 3);
    this.cableRest = new Float32Array(nV * 3);
    this.cableS = new Float32Array(nV);
    this.cablePerp = new Float32Array(nV * 3);
    this.cableOfCable = new Uint16Array(nV);
    this.colors = new Float32Array(nV * 3);

    let vi = 0;
    g.cables.forEach((c, ci) => {
      // 面外方向: 索向量 × 竖直方向
      const dx = c.bx - c.ax, dy = c.by - c.ay, dz = c.bz - c.az;
      const len = Math.hypot(dx, dy, dz);
      const ux = dx / len, uy = dy / len, uz = dz / len;
      // perp = normalize(cross(u, up))
      let px = uz * 1 - 0, py = 0, pz = -ux * 1 - 0;
      const pl = Math.hypot(px, py, pz) || 1;
      px /= pl; pz /= pl;
      for (let s = 0; s < SEGS; s++) {
        for (let e = 0; e < 2; e++) {
          const t = (s + e) / SEGS;
          const x = c.ax + dx * t, y = c.ay + dy * t, z = c.az + dz * t;
          const i3 = vi * 3;
          this.cableRest[i3] = x; this.cableRest[i3 + 1] = y; this.cableRest[i3 + 2] = z;
          this.cablePos[i3] = x; this.cablePos[i3 + 1] = y; this.cablePos[i3 + 2] = z;
          this.cableS[vi] = t;
          this.cablePerp[i3] = px; this.cablePerp[i3 + 1] = py; this.cablePerp[i3 + 2] = pz;
          this.cableOfCable[vi] = ci;
          vi++;
        }
      }
    });

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.cablePos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    this.updateColors();
    const mat = new THREE.LineBasicMaterial({ vertexColors: true });
    this.cableLines = new THREE.LineSegments(geo, mat);
    this.cableLines.frustumCulled = false;
    this.scene.add(this.cableLines);

    // 水线: InstancedMesh 小圆柱, 贴在索表面
    const rivGeo = new THREE.CylinderGeometry(0.09, 0.09, 6, 5);
    const rivMat = new THREE.MeshStandardMaterial({ color: 0x7ec8ff, emissive: 0x1a4a6a, roughness: 0.3 });
    this.rivulets = new THREE.InstancedMesh(rivGeo, rivMat, NC);
    this.rivulets.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.rivulets.frustumCulled = false;
    this.scene.add(this.rivulets);
  }

  private updateColors() {
    const g = this.bridge;
    const base = new THREE.Color(0xd8c26a);
    const hot = new THREE.Color(0xff5544);
    let vi = 0;
    g.cables.forEach((c, ci) => {
      const col = ci === this.highlightId ? hot : base;
      for (let k = 0; k < SEGS * 2; k++) {
        this.colors[vi * 3] = col.r; this.colors[vi * 3 + 1] = col.g; this.colors[vi * 3 + 2] = col.b;
        vi++;
      }
    });
    if (this.cableLines) (this.cableLines.geometry.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
  }

  setHighlight(cableIdx: number) {
    this.highlightId = cableIdx;
    this.updateColors();
  }

  /** 每帧调用: 用模态坐标更新索形; q 为 NC*3, beta 为水线角, ampScale 放大倍数, raining 控制水线显隐 */
  updateCables(q: Float32Array | null, beta: Float32Array | null, ampScale: number, raining: boolean) {
    const g = this.bridge;
    if (!g || !this.cableLines) return;
    const nV = this.cableOfCable.length;
    const pos = this.cablePos, rest = this.cableRest, S = this.cableS, P = this.cablePerp, OC = this.cableOfCable;
    if (q) {
      for (let i = 0; i < nV; i++) {
        const ci = OC[i];
        const s = S[i];
        const k = ci * N_MODES;
        // 振型叠加: Σ q_n·sin(nπs), 一阶为主
        const d = (q[k] * Math.sin(Math.PI * s)
          + q[k + 1] * Math.sin(2 * Math.PI * s)
          + q[k + 2] * Math.sin(3 * Math.PI * s)) * ampScale;
        const i3 = i * 3;
        pos[i3] = rest[i3] + P[i3] * d;
        pos[i3 + 1] = rest[i3 + 1] + P[i3 + 1] * d - Math.abs(d) * 0.25; // 少量竖向分量
        pos[i3 + 2] = rest[i3 + 2] + P[i3 + 2] * d;
      }
      (this.cableLines.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    } else {
      pos.set(rest);
      (this.cableLines.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    }

    // 水线位置: 跨中附近, 绕索轴旋转 beta
    if (this.rivulets) {
      this.rivulets.visible = raining;
      if (raining && beta) {
        const m = new THREE.Matrix4();
        const qt = new THREE.Quaternion();
        const up = new THREE.Vector3();
        const posV = new THREE.Vector3();
        const axis = new THREE.Vector3();
        const offset = new THREE.Vector3();
        const scaleM = new THREE.Vector3(1, 1, 1);
        g.cables.forEach((c, ci) => {
          const s = 0.5;
          const dx = c.bx - c.ax, dy = c.by - c.ay, dz = c.bz - c.az;
          axis.set(dx, dy, dz).normalize();
          // 索表面偏移: 取垂直于索轴的水平面内方向, 绕轴旋转 beta
          offset.set(0, 1, 0).cross(axis).normalize();
          offset.applyAxisAngle(axis, beta[ci]);
          const r = c.diameter / 2 + 0.08;
          posV.set(
            c.ax + dx * s + offset.x * r,
            c.ay + dy * s + offset.y * r,
            c.az + dz * s + offset.z * r,
          );
          qt.setFromUnitVectors(up.set(0, 1, 0), axis);
          m.compose(posV, qt, scaleM);
          this.rivulets.setMatrixAt(ci, m);
        });
        this.rivulets.instanceMatrix.needsUpdate = true;
      }
    }
  }

  private animate() {
    if (this.disposed) return;
    requestAnimationFrame(this.animate);
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.disposed = true;
    this.resizeObs.disconnect();
    this.renderer.dispose();
    this.container.removeChild(this.renderer.domElement);
  }
}
