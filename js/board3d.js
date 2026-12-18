// BusinessCity – 3D-Spielbrett mit Modellen, Würfeln, Karten und Kameraregie
import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.min.js';
import { FIELDS, GROUPS, eraName, buildingName } from './config.js';
import { short } from './format.js';

const PI = Math.PI;
const T = 1;                       // Feldbreite
const D = 1.55;                    // Feldtiefe / Ecke
const HALF = (9 * T + 2 * D) / 2;  // 6.05
const EDGE = HALF - D / 2;         // 5.275
const TILE_H = 0.16;
const TOP = TILE_H;                // Oberkante der Felder

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp01 = (t) => Math.max(0, Math.min(1, t));

function tileInfo(i) {
  if (i % 10 === 0) {
    const c = { 0: [EDGE, EDGE], 10: [-EDGE, EDGE], 20: [-EDGE, -EDGE], 30: [EDGE, -EDGE] }[i];
    const rot = { 0: 0, 10: -PI / 2, 20: PI, 30: PI / 2 }[i];
    return { x: c[0], z: c[1], rot, w: D, d: D, corner: true };
  }
  if (i < 10) return { x: 5 - i, z: EDGE, rot: 0, w: T, d: D };
  if (i < 20) return { x: -EDGE, z: 5 - (i - 10), rot: -PI / 2, w: T, d: D };
  if (i < 30) return { x: -5 + (i - 20), z: -EDGE, rot: PI, w: T, d: D };
  return { x: EDGE, z: -5 + (i - 30), rot: PI / 2, w: T, d: D };
}

// lokale Feldkoordinaten (x entlang der Kante, z nach außen) → Welt
function tileToWorld(i, lx, lz, y = TOP) {
  const t = tileInfo(i);
  const c = Math.cos(t.rot);
  const s = Math.sin(t.rot);
  return new THREE.Vector3(t.x + lx * c + lz * s, y, t.z - lx * s + lz * c);
}

function outward(i) {
  const t = tileInfo(i);
  if (t.corner) return new THREE.Vector3(Math.sign(t.x), 0, Math.sign(t.z)).normalize();
  return new THREE.Vector3(Math.sin(t.rot), 0, Math.cos(t.rot));
}

// ---------- Canvas-Hilfen ----------
function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function wrapText(ctx, text, maxW) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxW && line) { lines.push(line); line = w; } else line = test;
  }
  if (line) lines.push(line);
  // sehr lange Einzelwörter mit Bindestrich trennen
  return lines.flatMap((l) => {
    if (ctx.measureText(l).width <= maxW) return [l];
    const out = [];
    let cur = '';
    for (const ch of l) {
      if (ctx.measureText(cur + ch + '-').width > maxW) { out.push(cur + '-'); cur = ch; } else cur += ch;
    }
    out.push(cur);
    return out;
  });
}

function tex(c) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// ---------- Materialien ----------
const M = {};
function initMaterials() {
  M.wall = new THREE.MeshStandardMaterial({ color: 0xf2ebe0, roughness: 0.8 });
  M.dark = new THREE.MeshStandardMaterial({ color: 0x1d2433, roughness: 0.6 });
  M.black = new THREE.MeshStandardMaterial({ color: 0x15171c, roughness: 0.45, metalness: 0.2 });
  M.glass = new THREE.MeshStandardMaterial({ color: 0x8fd0ff, roughness: 0.12, metalness: 0.7, emissive: 0x0a2a44, emissiveIntensity: 0.6 });
  M.gold = new THREE.MeshStandardMaterial({ color: 0xffc23d, roughness: 0.25, metalness: 0.9 });
  M.brown = new THREE.MeshStandardMaterial({ color: 0x6b4226, roughness: 0.6 });
  M.white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 });
  M.tile = new THREE.MeshStandardMaterial({ color: 0xe9dfcb, roughness: 0.9 });
  M.wood = new THREE.MeshStandardMaterial({ color: 0x3a2516, roughness: 0.7 });
  M.felt = new THREE.MeshStandardMaterial({ color: 0x14532d, roughness: 1 });
  // Fenster-Textur
  const c = canvas(64, 64);
  const g = c.getContext('2d');
  g.fillStyle = '#c9cfd8';
  g.fillRect(0, 0, 64, 64);
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      g.fillStyle = Math.random() < 0.7 ? '#ffe9a8' : '#4b6584';
      g.fillRect(4 + x * 15, 4 + y * 15, 10, 10);
    }
  }
  M.winTex = tex(c);
  M.winTex.wrapS = M.winTex.wrapT = THREE.RepeatWrapping;
  M.winCache = {};
  M.ownerCache = {};
}

function winMat(h) {
  const key = Math.max(1, Math.round(h * 4));
  if (!M.winCache[key]) {
    const t = M.winTex.clone();
    t.repeat.set(1, key / 2);
    t.needsUpdate = true;
    M.winCache[key] = new THREE.MeshStandardMaterial({ map: t, roughness: 0.5, metalness: 0.2, emissive: 0x332200, emissiveMap: t, emissiveIntensity: 0.25 });
  }
  return M.winCache[key];
}

function ownerMat(color, glow = false) {
  const key = color + (glow ? 'g' : '');
  if (!M.ownerCache[key]) {
    M.ownerCache[key] = new THREE.MeshStandardMaterial({
      color, roughness: 0.45, metalness: 0.15,
      emissive: glow ? color : 0x000000, emissiveIntensity: glow ? 0.8 : 0,
    });
  }
  return M.ownerCache[key];
}

// ---------- Modelle ----------
function mesh(geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function buildingModel(level, color) {
  const g = new THREE.Group();
  const own = ownerMat(color);
  const B = (w, h, d, mat, x = 0, y = 0, z = 0) => { const m = mesh(new THREE.BoxGeometry(w, h, d), mat, x, y + h / 2, z); g.add(m); return m; };
  const roof = (r, h, y, mat = own) => { const m = mesh(new THREE.ConeGeometry(r, h, 4), mat, 0, y + h / 2, 0); m.rotation.y = PI / 4; g.add(m); };
  const L = level;
  if (L === 1) { // Kiosk
    B(0.32, 0.24, 0.26, M.wall);
    B(0.4, 0.035, 0.34, own, 0, 0.24, 0.03);
    B(0.24, 0.09, 0.01, M.glass, 0, 0.08, 0.131);
  } else if (L === 2) { // Laden
    B(0.52, 0.32, 0.4, M.wall);
    B(0.56, 0.04, 0.44, own, 0, 0.32);
    B(0.4, 0.12, 0.01, M.glass, 0, 0.08, 0.201);
    B(0.3, 0.07, 0.02, own, 0, 0.24, 0.21);
  } else if (L === 3) { // Wohnhaus
    B(0.46, 0.34, 0.42, M.wall);
    roof(0.38, 0.26, 0.34);
    B(0.09, 0.16, 0.01, M.brown, 0, 0, 0.211);
    B(0.1, 0.08, 0.01, M.glass, -0.14, 0.17, 0.211);
    B(0.1, 0.08, 0.01, M.glass, 0.14, 0.17, 0.211);
  } else if (L === 4) { // Bürohaus
    B(0.5, 0.7, 0.44, winMat(0.7));
    B(0.54, 0.05, 0.48, own, 0, 0.7);
  } else if (L === 5) { // Hotel
    B(0.62, 0.95, 0.44, winMat(0.95));
    B(0.66, 0.06, 0.48, own, 0, 0.95);
    B(0.4, 0.12, 0.04, own, 0, 0.62, 0.24);
    B(0.7, 0.12, 0.5, M.wall);
  } else if (L === 6) { // Einkaufszentrum
    B(0.78, 0.4, 0.56, M.wall);
    B(0.8, 0.06, 0.58, own, 0, 0.2);
    const dome = mesh(new THREE.SphereGeometry(0.22, 20, 12, 0, PI * 2, 0, PI / 2), M.glass, 0, 0.4, 0);
    g.add(dome);
  } else if (L === 7) { // Hochhaus
    B(0.42, 1.5, 0.42, winMat(1.5));
    B(0.46, 0.08, 0.46, own, 0, 1.5);
    B(0.6, 0.15, 0.55, own);
  } else if (L === 8) { // Wolkenkratzer
    B(0.5, 1.0, 0.5, winMat(1));
    B(0.4, 0.8, 0.4, winMat(0.8), 0, 1.0);
    B(0.3, 0.6, 0.3, winMat(0.6), 0, 1.8);
    B(0.32, 0.05, 0.32, own, 0, 2.4);
    g.add(mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.5, 6), M.gold, 0, 2.7, 0));
  } else if (L === 9) { // Konzernzentrale
    B(0.3, 1.8, 0.34, winMat(1.8), -0.2, 0);
    B(0.3, 1.45, 0.34, winMat(1.45), 0.2, 0);
    B(0.14, 0.12, 0.2, own, 0, 1.1);
    B(0.34, 0.06, 0.38, own, -0.2, 1.8);
    B(0.34, 0.06, 0.38, own, 0.2, 1.45);
    B(0.82, 0.18, 0.5, own);
  } else if (L === 10) { // Arkologie
    g.add(mesh(new THREE.CylinderGeometry(0.05, 0.42, 2.2, 6), M.glass, 0, 1.1, 0));
    for (let k = 0; k < 3; k++) {
      const r = 0.38 - k * 0.11;
      const ring = mesh(new THREE.TorusGeometry(r, 0.025, 8, 24), own, 0, 0.35 + k * 0.6, 0);
      ring.rotation.x = PI / 2;
      g.add(ring);
    }
  } else { // Megastrukturen
    const n = L - 10;
    const h = Math.min(3.4, 2.2 + 0.12 * n);
    g.add(mesh(new THREE.CylinderGeometry(0.2, 0.34, h, 8), M.black, 0, h / 2, 0));
    const glow = ownerMat(color, true);
    const rings = Math.min(8, 2 + n);
    for (let k = 0; k < rings; k++) {
      const ring = mesh(new THREE.TorusGeometry(0.31 - (k / rings) * 0.1, 0.022, 8, 24), glow, 0, 0.3 + (k / rings) * (h - 0.4), 0);
      ring.rotation.x = PI / 2;
      g.add(ring);
    }
    g.add(mesh(new THREE.ConeGeometry(0.08, 0.6, 8), glow, 0, h + 0.3, 0));
    const pad = mesh(new THREE.CylinderGeometry(0.4, 0.42, 0.08, 16), own, 0, 0.04, 0);
    g.add(pad);
  }
  return g;
}

function flagModel(color) {
  const g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.42, 6), M.white, 0, 0.21, 0));
  const f = mesh(new THREE.BoxGeometry(0.2, 0.12, 0.01), ownerMat(color), 0.1, 0.35, 0);
  g.add(f);
  g.add(mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.03, 12), ownerMat(color), 0, 0.015, 0));
  return g;
}

function tokenModel(pi, color) {
  const g = new THREE.Group();
  const col = ownerMat(color);
  const base = mesh(new THREE.CylinderGeometry(0.17, 0.19, 0.05, 24), col, 0, 0.025, 0);
  g.add(base);
  if (pi === 0) { // Unternehmer-Figur (gold)
    const pts = [[0, 0], [0.15, 0], [0.15, 0.03], [0.11, 0.06], [0.07, 0.12], [0.05, 0.3], [0.1, 0.33], [0.05, 0.36], [0, 0.36]]
      .map(([x, y]) => new THREE.Vector2(x, y));
    g.add(mesh(new THREE.LatheGeometry(pts, 24), M.gold, 0, 0.05, 0));
    g.add(mesh(new THREE.SphereGeometry(0.085, 20, 14), M.gold, 0, 0.49, 0));
    g.add(mesh(new THREE.BoxGeometry(0.1, 0.07, 0.03), col, 0.1, 0.2, 0.05));
  } else if (pi === 1) { // Zylinder
    g.add(mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.02, 28), M.black, 0, 0.07, 0));
    g.add(mesh(new THREE.CylinderGeometry(0.12, 0.13, 0.32, 24), M.black, 0, 0.24, 0));
    g.add(mesh(new THREE.CylinderGeometry(0.132, 0.135, 0.05, 24), col, 0, 0.11, 0));
  } else if (pi === 2) { // Aktenkoffer
    g.add(mesh(new THREE.BoxGeometry(0.32, 0.24, 0.1), M.brown, 0, 0.17, 0));
    g.add(mesh(new THREE.BoxGeometry(0.33, 0.03, 0.105), col, 0, 0.2, 0));
    const handle = mesh(new THREE.TorusGeometry(0.06, 0.014, 8, 16, PI), M.gold, 0, 0.29, 0);
    g.add(handle);
    g.add(mesh(new THREE.BoxGeometry(0.04, 0.03, 0.11), M.gold, 0, 0.25, 0));
  } else { // Sonnenhut
    g.add(mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.02, 28), M.white, 0, 0.08, 0));
    g.add(mesh(new THREE.SphereGeometry(0.12, 24, 12, 0, PI * 2, 0, PI / 2), M.white, 0, 0.08, 0));
    g.add(mesh(new THREE.CylinderGeometry(0.122, 0.122, 0.035, 24), col, 0, 0.1, 0));
    g.add(mesh(new THREE.SphereGeometry(0.04, 12, 8), ownerMat('#ff7eb6'), 0.1, 0.13, 0.05));
  }
  g.scale.setScalar(1.45);
  return g;
}

function plateSprite(emoji, color) {
  const c = canvas(128, 128);
  const g = c.getContext('2d');
  g.fillStyle = color;
  g.beginPath(); g.arc(64, 64, 58, 0, PI * 2); g.fill();
  g.fillStyle = '#ffffff';
  g.beginPath(); g.arc(64, 64, 48, 0, PI * 2); g.fill();
  g.font = '64px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(emoji, 64, 68);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex(c), depthTest: false, transparent: true }));
  sp.scale.set(0.42, 0.42, 1);
  sp.renderOrder = 10;
  return sp;
}

const DIE_FACES = [3, 4, 1, 6, 2, 5]; // +x, -x, +y, -y, +z, -z
const DIE_TOP = {
  1: [0, 0, 0], 6: [PI, 0, 0], 3: [0, 0, PI / 2], 4: [0, 0, -PI / 2], 2: [-PI / 2, 0, 0], 5: [PI / 2, 0, 0],
};
const PIP = { 1: [[1, 1]], 2: [[0, 0], [2, 2]], 3: [[0, 0], [1, 1], [2, 2]], 4: [[0, 0], [2, 0], [0, 2], [2, 2]], 5: [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]], 6: [[0, 0], [2, 0], [0, 1], [2, 1], [0, 2], [2, 2]] };

function dieMaterials() {
  return DIE_FACES.map((v) => {
    const c = canvas(128, 128);
    const g = c.getContext('2d');
    g.fillStyle = '#fbfbfd';
    g.fillRect(0, 0, 128, 128);
    g.fillStyle = v === 1 ? '#e63946' : '#1d2433';
    for (const [x, y] of PIP[v]) {
      g.beginPath();
      g.arc(28 + x * 36, 28 + y * 36, v === 1 ? 16 : 12, 0, PI * 2);
      g.fill();
    }
    return new THREE.MeshStandardMaterial({ map: tex(c), roughness: 0.35 });
  });
}

// ---------- Board3D ----------
export class Board3D {
  constructor(app, container) {
    this.app = app;
    this.container = container;
    this.lastFrame = performance.now();
    this.time = 0;
    this.visible = false;
    this.fieldState = [];
    this.tokenAnim = [];
    this.shot = { type: 'overview' };
    this.shotUntil = 0;
    this.userUntil = 0;
    this.overviewAngle = 0.35;
    initMaterials();
    this.initScene();
    this.buildBoard();
    this.buildCenter();
    this.buildDice();
    this.buildCard();
    this.bindInput();
    new ResizeObserver(() => this.resize()).observe(container);
    this.resize();
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  get g() { return this.app.game; }

  initScene() {
    const r = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    r.outputColorSpace = THREE.SRGBColorSpace;
    this.container.prepend(r.domElement);
    this.renderer = r;

    const s = new THREE.Scene();
    s.background = new THREE.Color(0x0d1522);
    s.fog = new THREE.Fog(0x0d1522, 30, 60);
    this.scene = s;

    const cam = new THREE.PerspectiveCamera(42, 1, 0.1, 200);
    cam.position.set(0, 15, 14);
    this.camera = cam;

    const ctl = new OrbitControls(cam, r.domElement);
    ctl.target.set(0, 0, 0);
    ctl.maxPolarAngle = PI * 0.47;
    ctl.minDistance = 3;
    ctl.maxDistance = 34;
    ctl.enablePan = true;
    ctl.update();
    this.controls = ctl;

    s.add(new THREE.HemisphereLight(0xdfe9ff, 0x2a1d12, 0.75));
    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.set(8, 16, 6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = -9; sc.right = 9; sc.top = 9; sc.bottom = -9; sc.near = 1; sc.far = 40;
    sun.shadow.bias = -0.0005;
    s.add(sun);
    const fill = new THREE.DirectionalLight(0x9db7ff, 0.5);
    fill.position.set(-10, 8, -8);
    s.add(fill);

    // Tisch & Brettsockel
    const table = mesh(new THREE.CylinderGeometry(24, 24, 0.4, 64), M.felt, 0, -0.75, 0);
    table.castShadow = false;
    s.add(table);
    const base = mesh(new THREE.BoxGeometry(HALF * 2 + 0.5, 0.55, HALF * 2 + 0.5), M.wood, 0, -0.275, 0);
    s.add(base);
  }

  buildBoard() {
    this.tiles = [];
    this.pickables = [];
    FIELDS.forEach((f, i) => {
      const t = tileInfo(i);
      const grp = new THREE.Group();
      grp.position.set(t.x, 0, t.z);
      grp.rotation.y = t.rot;
      const box = mesh(new THREE.BoxGeometry(t.w - 0.04, TILE_H, t.d - 0.04), M.tile, 0, TILE_H / 2, 0);
      box.userData.fi = i;
      grp.add(box);
      this.pickables.push(box);
      // Beschriftung
      const cw = 256;
      const ch = Math.round(256 * (t.d / t.w));
      const cv = canvas(cw, ch);
      const tx = tex(cv);
      const label = new THREE.Mesh(new THREE.PlaneGeometry(t.w - 0.06, t.d - 0.06), new THREE.MeshStandardMaterial({ map: tx, roughness: 0.85 }));
      label.rotation.x = -PI / 2;
      label.position.y = TILE_H + 0.002;
      label.receiveShadow = true;
      label.userData.fi = i;
      grp.add(label);
      this.pickables.push(label);
      // Farbband
      let band = null;
      if (f.type === 'street') {
        band = mesh(new THREE.BoxGeometry(t.w - 0.06, 0.05, 0.34), new THREE.MeshStandardMaterial({ color: GROUPS[f.group].color, roughness: 0.5, emissive: GROUPS[f.group].color, emissiveIntensity: 0 }), 0, TILE_H + 0.025, -t.d / 2 + 0.2);
        band.userData.fi = i;
        grp.add(band);
        this.pickables.push(band);
      }
      const holder = new THREE.Group();
      holder.position.set(0, TILE_H + (band ? 0.05 : 0), -t.d / 2 + 0.38);
      grp.add(holder);
      this.scene.add(grp);
      this.tiles[i] = { fi: i, grp, cv, tx, band, holder, key: '', bkey: '', grow: 1, boom: 1 };
    });
  }

  buildCenter() {
    const size = 9 * T - 0.2;
    const cv = canvas(1024, 1024);
    this.centerCv = cv;
    this.centerTex = tex(cv);
    const plate = mesh(new THREE.BoxGeometry(size, 0.06, size), [M.tile, M.tile, new THREE.MeshStandardMaterial({ map: this.centerTex, roughness: 0.9 }), M.tile, M.tile, M.tile], 0, 0.03, 0);
    this.scene.add(plate);
    this.centerKey = '';
    // Kartenstapel
    const deck = (x, z, rot, color, icon, name) => {
      const c = canvas(256, 384);
      const g = c.getContext('2d');
      g.fillStyle = color; g.fillRect(0, 0, 256, 384);
      g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 10; g.strokeRect(14, 14, 228, 356);
      g.font = '120px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff';
      g.fillText(icon, 128, 160);
      g.font = 'bold 34px system-ui'; g.fillText(name, 128, 300);
      const topMat = new THREE.MeshStandardMaterial({ map: tex(c), roughness: 0.6 });
      const side = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.8 });
      const m = mesh(new THREE.BoxGeometry(1.1, 0.25, 1.65), [side, side, topMat, side, side, side], x, 0.06 + 0.125, z);
      m.rotation.y = rot;
      this.scene.add(m);
      return m;
    };
    this.decks = {
      chance: deck(-2.4, 2.2, PI / 4, '#e76f51', '❓', 'CHANCE'),
      event: deck(2.4, -2.2, PI / 4 + PI, '#3a86ff', '📰', 'STADTEREIGNIS'),
    };
  }

  drawCenter() {
    const s = this.g.s;
    const key = `${s.cityNo}|${s.era}`;
    if (key === this.centerKey) return;
    this.centerKey = key;
    const c = this.centerCv;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(512, 420, 50, 512, 512, 720);
    grd.addColorStop(0, '#24406b');
    grd.addColorStop(1, '#0f1a2c');
    g.fillStyle = grd;
    g.fillRect(0, 0, 1024, 1024);
    g.save();
    g.translate(512, 512);
    g.rotate(-PI / 4);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.globalAlpha = 0.55;
    g.font = '900 96px system-ui';
    g.fillStyle = '#ffffff';
    const w1 = g.measureText('Business').width;
    const w2 = g.measureText('City').width;
    g.textAlign = 'left';
    g.fillText('Business', -(w1 + w2) / 2, -30);
    g.fillStyle = '#ffb703';
    g.fillText('City', -(w1 + w2) / 2 + w1, -30);
    g.textAlign = 'center';
    g.font = '600 38px system-ui';
    g.fillStyle = '#a9b8d4';
    g.fillText(`Stadt ${s.cityNo}: ${s.cityName}`, 0, 50);
    g.font = '800 46px system-ui';
    g.fillStyle = '#ffb703';
    g.fillText(eraName(s.era), 0, 108);
    g.restore();
    this.centerTex.needsUpdate = true;
  }

  buildDice() {
    const mats = dieMaterials();
    const geo = new THREE.BoxGeometry(0.42, 0.42, 0.42);
    this.dice = [0, 1].map((k) => {
      const m = mesh(geo, mats, 0.6 * (k ? 1 : -1), 0.06 + 0.21, 0.6);
      this.scene.add(m);
      return { m, anim: null };
    });
  }

  buildCard() {
    const face = canvas(512, 768);
    this.cardCv = face;
    this.cardTex = tex(face);
    const g = new THREE.Group();
    const front = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 2.4), new THREE.MeshStandardMaterial({ map: this.cardTex, roughness: 0.6, side: THREE.FrontSide }));
    const back = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 2.4), new THREE.MeshStandardMaterial({ color: 0xe76f51, roughness: 0.6 }));
    back.rotation.y = PI;
    g.add(front);
    g.add(back);
    this.cardBack = back;
    g.visible = false;
    this.scene.add(g);
    this.card = { g, anim: null };
  }

  drawCardFace(c) {
    const g = this.cardCv.getContext('2d');
    const kindCol = { good: '#2fbf7f', bad: '#e5485f', neutral: '#5b8cff' }[c.kind];
    const deckCol = c.deck === 'chance' ? '#e76f51' : '#3a86ff';
    g.fillStyle = '#fffaf0';
    g.fillRect(0, 0, 512, 768);
    g.fillStyle = deckCol;
    g.fillRect(0, 0, 512, 150);
    g.strokeStyle = kindCol;
    g.lineWidth = 18;
    g.strokeRect(9, 9, 494, 750);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#fff';
    g.font = 'bold 44px system-ui';
    g.fillText(c.deck === 'chance' ? '❓ CHANCE' : '📰 STADTEREIGNIS', 256, 78);
    const p = this.g.P[c.pi];
    g.fillStyle = '#5b6578';
    g.font = '32px system-ui';
    g.fillText(`${p.emoji} ${p.name}`, 256, 205);
    g.fillStyle = '#1d2433';
    g.font = 'bold 54px system-ui';
    const tl = wrapText(g, c.title, 440);
    tl.forEach((l, k) => g.fillText(l, 256, 290 + k * 60));
    g.font = '34px system-ui';
    g.fillStyle = '#2c3446';
    const lines = wrapText(g, c.text, 430).slice(0, 8);
    const y0 = 300 + tl.length * 60 + 30;
    lines.forEach((l, k) => g.fillText(l, 256, y0 + k * 44));
    g.fillStyle = kindCol;
    g.font = 'bold 30px system-ui';
    g.fillText({ good: 'GLÜCK GEHABT', bad: 'PECH GEHABT', neutral: 'FÜR ALLE' }[c.kind], 256, 712);
    this.cardTex.needsUpdate = true;
    this.cardBack.material.color.set(deckCol);
  }

  // ---------- Tokens ----------
  attach(game) {
    if (this.tokens) this.tokens.forEach((t) => { this.scene.remove(t.grp); this.scene.remove(t.ring); this.scene.remove(t.plate); });
    this.tokens = game.P.map((p, i) => {
      const grp = tokenModel(i, p.color);
      this.scene.add(grp);
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.3, 32), new THREE.MeshBasicMaterial({ color: p.color, transparent: true, opacity: 0.9, side: THREE.DoubleSide }));
      ring.rotation.x = -PI / 2;
      this.scene.add(ring);
      const plate = plateSprite(p.emoji, p.color);
      this.scene.add(plate);
      const pos = this.restPos(i, p.pos);
      grp.position.copy(pos);
      return { grp, ring, plate, anim: null, fi: p.pos };
    });
    this.tiles.forEach((t) => { t.key = ''; t.bkey = ''; });
    this.centerKey = '';
    this.card.g.visible = false;
    game.on((type, d) => this.onEvent(type, d));
    this.shot = { type: 'overview' };
    this.sync(true);
  }

  restPos(pi, fi) {
    const off = [[-0.24, 0.12], [0.24, 0.12], [-0.24, 0.5], [0.24, 0.5]][pi % 4];
    const t = tileInfo(fi);
    if (t.corner) return tileToWorld(fi, off[0] * 1.4, off[1] * 0.9 - 0.1);
    return tileToWorld(fi, off[0], off[1]);
  }

  // ---------- Events ----------
  onEvent(type, d) {
    if (!this.visible) return;
    const tm = this.app.turnMs();
    const cine = this.g.s.settings.cinematic;
    const slow = tm >= 300;
    switch (type) {
      case 'dice':
        this.rollDice(d.d1, d.d2, Math.min(700, tm * 0.7));
        if (cine) this.setShot({ type: slow ? 'follow' : 'overview', pi: d.pi });
        break;
      case 'move':
        this.moveToken(d, tm);
        break;
      case 'card': {
        const delay = this.travelLeft();
        this.showCard(this.g.s.lastCard, tm, delay);
        if (cine && slow) {
          const hold = this.cardHold(tm);
          this.nextShot = null;
          this.schedule({ type: 'card' }, hold + 200, delay);
          this.app.hold(delay + hold);
        }
        break;
      }
      case 'buy':
      case 'takeover':
        if (cine && tm >= 600) {
          const delay = this.travelLeft();
          if (this.schedule({ type: 'field', fi: d.fi }, 1000, delay)) this.app.hold(delay + 800);
        }
        break;
      case 'festival':
        if (cine && slow) {
          const delay = this.travelLeft();
          if (this.schedule({ type: 'field', fi: 20 }, 1500, delay)) this.app.hold(delay + 1200);
        }
        break;
      case 'era':
        if (cine) { this.setShot({ type: 'overview', sweep: true }, 3500); this.app.hold(slow ? 1800 : 0); }
        break;
      default:
        break;
    }
  }

  setShot(shot, ms = 0) {
    if (this.shotUntil > performance.now() && !ms && (this.shot.type === 'card' || this.shot.type === 'field')) return; // Aufnahme nicht unterbrechen
    this.shot = shot;
    this.shotUntil = ms ? performance.now() + ms : 0;
  }

  moveToken(d, tm) {
    const tk = this.tokens && this.tokens[d.pi];
    if (!tk) return;
    const n = d.n === undefined ? (d.to - d.from + 40) % 40 : d.n;
    if (d.jump || tm < 200 || n === 0 || document.hidden) {
      tk.anim = { path: [d.to], k: 0, t: 0, per: Math.min(300, tm * 0.5), from: tk.grp.position.clone(), jump: !!d.jump };
      return;
    }
    const steps = Math.abs(n);
    const dir = n > 0 ? 1 : -1;
    const path = [];
    let p = d.from;
    for (let k = 0; k < steps; k++) { p = (p + dir + 40) % 40; path.push(p); }
    const per = Math.max(45, Math.min(180, (tm * 0.65) / steps));
    tk.anim = { path, k: 0, t: 0, per, from: tk.grp.position.clone() };
    this.arrival = performance.now() + per * steps;
  }

  // Verzögerung bis die ziehende Figur angekommen ist
  travelLeft() {
    return Math.max(0, (this.arrival || 0) - performance.now());
  }

  schedule(shot, ms, delay) {
    const at = performance.now() + delay;
    const cur = this.nextShot;
    const prio = { card: 3, field: 2 };
    if (cur && (prio[cur.shot.type] || 0) > (prio[shot.type] || 0)) return false;
    if (this.shot.type === 'card' && this.shotUntil > performance.now()) return false;
    this.nextShot = { shot, ms, at };
    return true;
  }

  rollDice(d1, d2, ms) {
    const dur = Math.max(250, ms);
    [d1, d2].forEach((v, k) => {
      const die = this.dice[k];
      const target = new THREE.Quaternion().setFromEuler(new THREE.Euler(...DIE_TOP[v]));
      const yaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.random() * PI * 2);
      const end = yaw.multiply(target);
      const axis = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
      const restX = (k ? 0.55 : -0.55) + (Math.random() - 0.5) * 0.4;
      const restZ = 0.7 + (Math.random() - 0.5) * 0.6;
      die.anim = {
        t: 0, dur, end, axis, spin: PI * (4 + Math.random() * 3),
        from: new THREE.Vector3(restX * 0.3 - 1.4, 1.6, restZ + 1.4),
        to: new THREE.Vector3(restX, 0.06 + 0.21, restZ),
      };
    });
  }

  cardHold(tm) {
    return tm >= 300 ? Math.max(1400, 3000 / this.g.s.settings.speed) : 900;
  }

  showCard(c, tm, delay = 0) {
    if (!c) return;
    const deck = this.decks[c.deck] || this.decks.chance;
    this.card.anim = { t: -delay, total: this.cardHold(tm) + 600, from: deck.position.clone().setY(0.35), c, drawn: false };
  }

  // ---------- Eingabe ----------
  bindInput() {
    const el = this.renderer.domElement;
    const ray = new THREE.Raycaster();
    let down = null;
    this.controls.addEventListener('start', () => { this.userActive = true; });
    this.controls.addEventListener('end', () => { this.userActive = false; this.userUntil = performance.now() + 7000; });
    el.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
    el.addEventListener('pointerup', (e) => {
      if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
      const r = el.getBoundingClientRect();
      const v = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(v, this.camera);
      const hit = ray.intersectObjects(this.pickables, false)[0];
      if (hit) this.app.ui.showFieldInfo(hit.object.userData.fi);
    });
    el.addEventListener('wheel', () => { this.userUntil = performance.now() + 7000; }, { passive: true });
  }

  // Bildschirmposition eines Feldes (für Tests/Tooltips)
  screenPos(fi) {
    const t = tileInfo(fi);
    const v = new THREE.Vector3(t.x, TOP, t.z).project(this.camera);
    const r = this.renderer.domElement.getBoundingClientRect();
    return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height];
  }

  // Kamera-Voreinstellungen aus dem HUD
  view(kind) {
    const now = performance.now();
    this.userUntil = 0;
    const cam = this.camera.position;
    const az = Math.atan2(cam.x, cam.z);
    if (kind === 'overview' && this.g.s.settings.cinematic) { this.overviewAngle = az; this.nextShot = null; this.shot = { type: 'overview' }; this.shotUntil = now + 2500; return; }
    let pos;
    if (kind === 'overview') pos = new THREE.Vector3(Math.sin(az) * 14, 13, Math.cos(az) * 14);
    else if (kind === 'top') pos = new THREE.Vector3(0.01, 19, 0.6);
    else {
      const a = az + (kind === 'left' ? -PI / 2 : PI / 2);
      pos = new THREE.Vector3(Math.sin(a) * 13, 11, Math.cos(a) * 13);
    }
    // Eingriff des Spielers hat immer Vorrang vor der Regie
    this.nextShot = null;
    this.shot = { type: 'fixed', pos, target: new THREE.Vector3(0, 0, 0) };
    this.shotUntil = this.g.s.settings.cinematic ? now + 8000 : 0;
  }

  // ---------- Darstellung ----------
  resize() {
    const w = this.container.clientWidth || 600;
    const h = this.container.clientHeight || 600;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = w < h ? 52 : 42;
    this.camera.updateProjectionMatrix();
  }

  setVisible(v) {
    this.visible = v;
    if (v) {
      this.resize();
      this.sync(true);
      const hint = document.getElementById('hint3d');
      if (hint) { hint.classList.remove('fade'); clearTimeout(this.hintT); this.hintT = setTimeout(() => hint.classList.add('fade'), 9000); }
    }
  }

  sync(force = false) {
    const g = this.g;
    if (!g) return;
    this.drawCenter();
    const s = g.s;
    FIELDS.forEach((f, i) => {
      const t = this.tiles[i];
      const pr = s.props[i];
      // Beschriftung
      let sub = '';
      let owner = -1;
      if (pr) {
        owner = pr.owner;
        sub = owner >= 0 ? `Miete ${short(g.rentOf(i))} €` : `${short(g.buyPrice(i, 0))} €`;
      } else if (f.type === 'festival') sub = `Topf ${short(s.pot)} €`;
      else if (f.type === 'start') sub = `+${short(g.salary(0))} €`;
      else if (f.type === 'tax') sub = f.taxKind === 'income' ? '10 % Bargeld' : '3 % Vermögen';
      else if (f.type === 'jail') sub = 'nur zu Besuch';
      const key = `${sub}|${owner}|${pr ? pr.level : ''}`;
      if (force || key !== t.key) {
        t.key = key;
        this.drawLabel(i, sub, owner, pr ? pr.level : 0);
      }
      // Gebäude
      if (pr) {
        const bkey = `${owner}:${pr.level}`;
        if (bkey !== t.bkey) {
          t.bkey = bkey;
          t.holder.clear();
          if (owner >= 0) {
            const color = g.P[owner].color;
            t.holder.add(pr.level > 0 ? buildingModel(pr.level, color) : flagModel(color));
            t.grow = force ? 1 : 0;
          }
        }
        if (t.band) {
          const m = g.boomMult(f.group);
          t.boom = m;
        }
      }
    });
  }

  drawLabel(i, sub, owner, level) {
    const f = FIELDS[i];
    const t = this.tiles[i];
    const c = t.cv;
    const g = c.getContext('2d');
    const W = c.width;
    const H = c.height;
    const corner = i % 10 === 0;
    g.fillStyle = corner ? '#f7ecd1' : '#f6f1e7';
    g.fillRect(0, 0, W, H);
    if (f.type === 'street') {
      g.fillStyle = GROUPS[f.group].color;
      g.fillRect(0, 0, W, H * 0.23);
    }
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    let y = f.type === 'street' ? H * 0.42 : H * 0.36;
    if (f.icon) {
      g.font = `${corner ? 120 : 84}px system-ui`;
      g.fillText(f.icon, W / 2, corner ? H * 0.32 : H * 0.3);
      y = corner ? H * 0.62 : H * 0.55;
    }
    g.fillStyle = '#1d2433';
    g.font = `bold ${corner ? 46 : 38}px system-ui`;
    const lines = wrapText(g, f.name, W - 24).slice(0, 2);
    lines.forEach((l, k) => g.fillText(l, W / 2, y + k * 42 - (lines.length - 1) * 21));
    if (sub) {
      g.font = `${owner >= 0 ? 'bold ' : ''}${corner ? 34 : 30}px system-ui`;
      g.fillStyle = owner >= 0 ? '#0a6b45' : '#4b5568';
      g.fillText(sub, W / 2, H * (corner ? 0.84 : 0.8));
    }
    if (owner >= 0) {
      const p = this.g.P[owner];
      g.fillStyle = p.color;
      g.fillRect(0, H - 22, W, 22);
      if (level > 0) {
        g.font = 'bold 26px system-ui';
        g.fillStyle = '#1d2433';
        g.fillText(`Stufe ${level} · ${buildingName(level)}`, W / 2, H * 0.9);
      }
    }
    t.tx.needsUpdate = true;
  }

  updateTokens(dt) {
    const g = this.g;
    this.tokens.forEach((tk, pi) => {
      const p = g.P[pi];
      const a = tk.anim;
      if (a) {
        a.t += dt * 1000;
        const target = this.restPos(pi, a.path[a.k]);
        const u = clamp01(a.t / a.per);
        const pos = a.from.clone().lerp(target, ease(u));
        pos.y = TOP + Math.sin(u * PI) * (a.jump ? 1.6 : 0.45);
        tk.grp.position.copy(pos);
        tk.fi = a.path[a.k];
        if (u >= 1) {
          a.k++;
          a.t = 0;
          a.from = target;
          if (a.k >= a.path.length) tk.anim = null;
        }
      } else {
        const target = this.restPos(pi, p.pos);
        tk.grp.position.lerp(target, 1 - Math.exp(-dt * 10));
        tk.fi = p.pos;
      }
      // Blickrichtung: zur Brettmitte
      const o = outward(tk.fi);
      tk.grp.rotation.y = Math.atan2(o.x, o.z);
      const active = g.s.turn === pi;
      tk.ring.visible = active;
      tk.ring.position.set(tk.grp.position.x, TOP + 0.01, tk.grp.position.z);
      tk.ring.scale.setScalar(1 + Math.sin(this.time * 5) * 0.12);
      tk.plate.position.set(tk.grp.position.x, tk.grp.position.y + 1.05 + (active ? 0.12 * Math.sin(this.time * 4) : 0), tk.grp.position.z);
      tk.plate.scale.setScalar(active ? 0.5 : 0.36);
    });
  }

  updateDice(dt) {
    for (const die of this.dice) {
      const a = die.anim;
      if (!a) continue;
      a.t += dt * 1000;
      const u = clamp01(a.t / a.dur);
      const e = ease(u);
      const pos = a.from.clone().lerp(a.to, e);
      pos.y = a.to.y + (1 - u) * 1.4 * Math.abs(Math.cos(u * PI * 1.5));
      die.m.position.copy(pos);
      const spin = new THREE.Quaternion().setFromAxisAngle(a.axis, (1 - e) * a.spin);
      die.m.quaternion.copy(a.end).multiply(spin);
      if (u >= 1) die.anim = null;
    }
  }

  cardPos() {
    return new THREE.Vector3(0, 2.3, 0);
  }

  updateCard(dt) {
    const c = this.card;
    const a = c.anim;
    if (!a) return;
    a.t += dt * 1000;
    const g = c.g;
    if (a.t < 0) { g.visible = false; return; }
    if (!a.drawn) { a.drawn = true; this.drawCardFace(a.c); g.visible = true; }
    const p = this.cardPos();
    const rise = clamp01(a.t / 450);
    const out = clamp01((a.t - (a.total - 350)) / 350);
    const pos = a.from.clone().lerp(p, ease(rise));
    pos.y += Math.sin(rise * PI) * 0.6 + out * 1.5;
    g.position.copy(pos);
    g.lookAt(this.camera.position);
    g.rotateY((1 - ease(clamp01((a.t - 150) / 500))) * PI); // Aufdecken
    const sc = 0.4 + 0.6 * ease(rise);
    g.scale.setScalar(sc * (1 - out * 0.6));
    if (a.t >= a.total) { c.anim = null; g.visible = false; }
  }

  updateBuildings(dt) {
    for (const t of this.tiles) {
      if (t.grow < 1) {
        t.grow = Math.min(1, t.grow + dt * 2.2);
        const k = t.grow;
        const s = k < 0.7 ? ease(k / 0.7) * 1.12 : 1.12 - 0.12 * ease((k - 0.7) / 0.3);
        t.holder.scale.set(1, Math.max(0.01, s), 1);
      } else if (t.holder.scale.y !== 1) t.holder.scale.set(1, 1, 1);
      if (t.band) {
        const m = t.boom || 1;
        t.band.material.emissiveIntensity = m > 1 ? 0.35 + 0.35 * Math.sin(this.time * 4) : 0;
        if (t.bandBoom !== m) {
          t.bandBoom = m;
          t.band.material.color.set(m < 1 ? '#555b66' : GROUPS[FIELDS[t.fi].group].color);
        }
      }
    }
  }

  // Kameraregie
  updateCamera(dt) {
    const now = performance.now();
    const s = this.g.s;
    if (this.nextShot && now >= this.nextShot.at) {
      const n = this.nextShot;
      this.nextShot = null;
      this.shot = n.shot;
      this.shotUntil = now + n.ms;
    }
    if (this.userActive || now < this.userUntil) return;
    if (this.shotUntil && now > this.shotUntil) {
      this.shotUntil = 0;
      this.shot = s.settings.cinematic ? { type: 'follow', pi: s.turn } : { type: 'free' };
    }
    if (!s.settings.cinematic && this.shot.type !== 'fixed' && this.shot.type !== 'overview') return;
    let pos;
    let target;
    let k = 1.8;
    const sh = this.shot;
    if (sh.type === 'free') return;
    if (sh.type === 'follow' && this.app.turnMs() < 300) sh.type = 'overview';
    if (sh.type === 'overview') {
      this.overviewAngle += dt * (sh.sweep ? 0.6 : 0.05);
      const a = this.overviewAngle;
      pos = new THREE.Vector3(Math.sin(a) * 14, 13, Math.cos(a) * 14);
      target = new THREE.Vector3(0, 0, 0);
      k = 1.2;
    } else if (sh.type === 'follow') {
      const tk = this.tokens[sh.pi ?? s.turn];
      const tp = tk.grp.position;
      const human = this.g.P[sh.pi ?? s.turn].human;
      const dir = new THREE.Vector3(tp.x, 0, tp.z);
      if (dir.lengthSq() < 0.01) dir.set(0, 0, 1);
      dir.normalize();
      target = new THREE.Vector3(tp.x * 0.55, 0, tp.z * 0.55);
      const dist = human ? 7 : 10;
      const hgt = human ? 6.5 : 9;
      const side = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(1.5);
      pos = target.clone().addScaledVector(dir, dist).add(side).setY(hgt);
      k = 1.6;
    } else if (sh.type === 'card') {
      const cp = this.cardPos();
      const cam = this.camera.position.clone().setY(0);
      if (cam.lengthSq() < 0.01) cam.set(0, 0, 1);
      cam.normalize();
      const portrait = this.camera.aspect < 1;
      pos = cp.clone().addScaledVector(cam, portrait ? 5.2 : 4.6).setY(cp.y + (portrait ? 0.4 : 1.2));
      target = cp.clone().setY(cp.y - (portrait ? 1.1 : 0.35));
      k = 4;
    } else if (sh.type === 'field') {
      const bp = tileToWorld(sh.fi, 0, -0.2);
      const o = outward(sh.fi);
      const side = new THREE.Vector3(-o.z, 0, o.x).multiplyScalar(1.2);
      pos = bp.clone().addScaledVector(o, 5.2).add(side).setY(5.2);
      target = bp.clone().setY(0.9);
      k = 2.6;
    } else if (sh.type === 'fixed') {
      pos = sh.pos;
      target = sh.target;
      k = 2.5;
      if (!s.settings.cinematic && this.camera.position.distanceTo(pos) < 0.05) { this.shot = { type: 'free' }; return; }
    }
    const f = 1 - Math.exp(-dt * k);
    this.camera.position.lerp(pos, f);
    this.controls.target.lerp(target, f);
    this.controls.update();
  }

  loop() {
    requestAnimationFrame(this.loop);
    const nowF = performance.now();
    const dt = Math.min(0.25, (nowF - this.lastFrame) / 1000);
    this.lastFrame = nowF;
    if (!this.visible || document.hidden || !this.g || !this.tokens) return;
    this.time += dt;
    this.syncTimer = (this.syncTimer || 0) + dt;
    if (this.syncTimer > 0.25) { this.syncTimer = 0; this.sync(); }
    this.updateTokens(dt);
    this.updateDice(dt);
    this.updateCard(dt);
    this.updateBuildings(dt);
    this.updateCamera(dt);
    this.renderer.render(this.scene, this.camera);
  }
}

export function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
  } catch (e) {
    return false;
  }
}
