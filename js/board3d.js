// BusinessCity – 3D-Spieltisch: Brett, Charaktere, Häuser, Besitzkarten, Geldfluss, Würfel, Karten und Kameraregie
import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.min.js';
import { RoundedBoxGeometry } from './vendor/RoundedBoxGeometry.js';
import { RoomEnvironment } from './vendor/RoomEnvironment.js';
import { FIELDS, GROUPS, GROUP_FIELDS, CHARACTERS, BAL, citySize, buildingName } from './config.js';
import { short } from './format.js';

const PI = Math.PI;
const T = 1;                       // Feldbreite
const D = 1.55;                    // Feldtiefe / Ecke
const HALF = (9 * T + 2 * D) / 2;  // 6.05
const EDGE = HALF - D / 2;         // 5.275
const TILE_H = 0.16;
const TOP = TILE_H;                // Oberkante der Felder
const TABLE_Y = -0.36;             // Tischplatte (Brett liegt darauf)
const FLOOR_Y = -1.7;
const TABLE_HALF = 8.1;
const SEAT_Y = -0.95;              // Sitzfläche der Stühle
const FIG_SCALE = 1.4;
const FONT = "'Inter', system-ui, sans-serif";
const SERIF = "'Fraunces', Georgia, serif";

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

// Sitzplätze der vier Spieler: 0 unten, 1 links, 2 oben, 3 rechts
const SEAT_R = 8.95;
function seatPos(pi) {
  return [new THREE.Vector3(0, 0, SEAT_R), new THREE.Vector3(-SEAT_R, 0, 0), new THREE.Vector3(0, 0, -SEAT_R), new THREE.Vector3(SEAT_R, 0, 0)][pi % 4];
}
// Im Sitz-Koordinatensystem: +z zeigt zum Brett, +x ist links vom Charakter
const DEED_Z = SEAT_R - 7.25;
const CASH_LOCAL = new THREE.Vector3(-4.75, TABLE_Y, DEED_Z - 0.1);
const BANK_POS = new THREE.Vector3(2.5, 0.06, 2.3);
const POT_POS = new THREE.Vector3(-2.5, 0.06, -2.3);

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

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function tex(c) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function shade(hex, amt) {
  const c = new THREE.Color(hex);
  const hsl = {};
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, clamp01(hsl.l + amt));
  return c;
}

function isDark(hex) {
  const n = parseInt(String(hex).slice(1), 16);
  return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) < 140;
}

// ---------- Materialien & Geometrien ----------
const M = {};
const G = {};
const std = (color, roughness = 0.6, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...extra });

function woodTexture(w, h, base, line, n = 60) {
  const c = canvas(w, h);
  const g = c.getContext('2d');
  g.fillStyle = base;
  g.fillRect(0, 0, w, h);
  for (let k = 0; k < n; k++) {
    g.strokeStyle = line;
    g.globalAlpha = 0.05 + Math.random() * 0.12;
    g.lineWidth = 1 + Math.random() * 3;
    const y = Math.random() * h;
    g.beginPath();
    g.moveTo(0, y);
    for (let x = 0; x <= w; x += 32) g.lineTo(x, y + Math.sin(x / 90 + k) * 4);
    g.stroke();
  }
  g.globalAlpha = 1;
  return tex(c);
}

function initMaterials() {
  M.wall = std(0xf4eee3, 0.75);
  M.dark = std(0x1d2433, 0.6);
  M.black = std(0x16181d, 0.4, { metalness: 0.2 });
  M.glass = std(0x9fd6ff, 0.08, { metalness: 0.6, emissive: 0x0b2c48, emissiveIntensity: 0.5 });
  M.gold = std(0xf2b43a, 0.28, { metalness: 0.85 });
  M.coin = std(0xf5c64e, 0.3, { metalness: 0.8 });
  M.brown = std(0x6b4226, 0.6);
  M.white = std(0xffffff, 0.45);
  M.tile = std(0xf1eadb, 0.85);
  M.chair = std(0x4a2f1c, 0.6);
  M.grey = std(0x8a8f99, 0.8);
  M.eye = std(0x14161b, 0.25);
  M.sclera = std(0xffffff, 0.3);
  M.shine = new THREE.MeshBasicMaterial({ color: 0xffffff });
  M.cheek = new THREE.MeshBasicMaterial({ color: 0xff7a8a, transparent: true, opacity: 0.35, depthWrite: false });
  M.metal = std(0xb8c4d6, 0.25, { metalness: 0.9 });
  M.chrome = std(0xd9dee6, 0.18, { metalness: 1 });
  M.shoe = std(0x22252c, 0.5);
  M.brick = std(0x9b4a3a, 0.8);
  M.lacquer = std(0x15263a, 0.32, { metalness: 0.1 });
  M.visor = std(0xa9dcff, 0.05, { metalness: 0.2, transparent: true, opacity: 0.32 });
  M.tableWood = new THREE.MeshStandardMaterial({ map: woodTexture(1024, 1024, '#5a3a24', '#2a170c', 90), roughness: 0.55, metalness: 0.05 });
  M.legWood = std(0x3e2717, 0.6);
  M.note = new THREE.MeshStandardMaterial({ map: noteTexture('#5fae6a', '#2f6e3a', '100'), roughness: 0.75 });
  M.noteBig = new THREE.MeshStandardMaterial({ map: noteTexture('#d8b24c', '#8a6a15', '1000'), roughness: 0.65 });
  M.noteSide = std(0xe8f1e4, 0.8);
  // Fenster-Textur
  const c = canvas(64, 64);
  const g = c.getContext('2d');
  g.fillStyle = '#d4d9e1';
  g.fillRect(0, 0, 64, 64);
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      g.fillStyle = Math.random() < 0.65 ? '#ffe3a1' : '#3e5873';
      g.fillRect(4 + x * 15, 4 + y * 15, 10, 10);
    }
  }
  M.winTex = tex(c);
  M.winTex.wrapS = M.winTex.wrapT = THREE.RepeatWrapping;
  M.winCache = {};
  M.ownerCache = {};
  M.deedCache = {};

  // geteilte Geometrien
  G.houseBody = new RoundedBoxGeometry(0.16, 0.12, 0.15, 1, 0.012);
  const tri = new THREE.Shape();
  tri.moveTo(-0.1, 0);
  tri.lineTo(0.1, 0);
  tri.lineTo(0, 0.085);
  tri.closePath();
  G.roof = new THREE.ExtrudeGeometry(tri, { depth: 0.17, bevelEnabled: false });
  G.roof.translate(0, 0, -0.085);
  G.chimney = new THREE.BoxGeometry(0.03, 0.07, 0.03);
  G.door = new THREE.PlaneGeometry(0.04, 0.065);
  G.win = new THREE.PlaneGeometry(0.035, 0.035);
  G.deed = new THREE.BoxGeometry(0.44, 0.012, 0.6);
  G.deedHouse = new THREE.BoxGeometry(0.06, 0.05, 0.06);
  G.deedHotel = new THREE.BoxGeometry(0.16, 0.06, 0.07);
  G.note = new THREE.BoxGeometry(0.5, 0.014, 0.25);
  G.coin = new THREE.CylinderGeometry(0.11, 0.11, 0.035, 20);
}

function noteTexture(col, dark, value) {
  const c = canvas(256, 128);
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 256, 128);
  grd.addColorStop(0, col);
  grd.addColorStop(1, dark);
  g.fillStyle = grd;
  g.fillRect(0, 0, 256, 128);
  g.strokeStyle = 'rgba(255,255,255,.55)';
  g.lineWidth = 5;
  g.strokeRect(9, 9, 238, 110);
  g.fillStyle = 'rgba(255,255,255,.22)';
  g.beginPath(); g.arc(128, 64, 38, 0, PI * 2); g.fill();
  g.fillStyle = '#fff';
  g.font = `900 50px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('€', 128, 66);
  g.font = `800 24px ${FONT}`;
  g.fillText(value, 46, 36);
  g.fillText(value, 210, 94);
  return tex(c);
}

function winMat(h) {
  const key = Math.max(1, Math.round(h * 4));
  if (!M.winCache[key]) {
    const t = M.winTex.clone();
    t.repeat.set(1, key / 2);
    t.needsUpdate = true;
    M.winCache[key] = new THREE.MeshStandardMaterial({ map: t, roughness: 0.35, metalness: 0.25, emissive: 0x332200, emissiveMap: t, emissiveIntensity: 0.3 });
  }
  return M.winCache[key];
}

function ownerMat(color, glow = false) {
  const key = String(color) + (glow ? 'g' : '');
  if (!M.ownerCache[key]) {
    M.ownerCache[key] = new THREE.MeshStandardMaterial({
      color, roughness: 0.42, metalness: 0.1,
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
const rbox = (w, h, d, mat, x = 0, y = 0, z = 0, r = 0.04) => mesh(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2, h / 2, d / 2)), mat, x, y, z);
const cap = (r, len, mat, x = 0, y = 0, z = 0) => mesh(new THREE.CapsuleGeometry(r, len, 5, 14), mat, x, y, z);
const addR = (parent, obj, rx, ry, rz) => { obj.rotation.set(rx, ry, rz); parent.add(obj); return obj; };

function towerModel(level, color) {
  const g = new THREE.Group();
  const own = ownerMat(color);
  const B = (w, h, d, mat, x = 0, y = 0, z = 0, r = 0.015) => { const m = rbox(w, h, d, mat, x, y + h / 2, z, r); g.add(m); return m; };
  const L = level;
  if (L === 5) { // Hotel
    B(0.66, 0.08, 0.5, M.wall);
    B(0.6, 0.86, 0.42, winMat(0.86), 0, 0.08);
    B(0.66, 0.06, 0.48, own, 0, 0.94);
    B(0.3, 0.12, 0.05, ownerMat(color, true), 0, 1.0, 0.12);
    B(0.38, 0.025, 0.16, own, 0, 0.24, 0.27);
    B(0.16, 0.16, 0.01, M.glass, 0, 0.08, 0.215, 0.004);
  } else if (L === 6) { // Einkaufszentrum
    B(0.8, 0.4, 0.58, M.wall);
    B(0.82, 0.06, 0.6, own, 0, 0.2);
    g.add(mesh(new THREE.SphereGeometry(0.22, 24, 12, 0, PI * 2, 0, PI / 2), M.glass, 0, 0.4, 0));
  } else if (L === 7) { // Hochhaus
    B(0.62, 0.16, 0.56, own);
    B(0.42, 1.5, 0.42, winMat(1.5), 0, 0.16);
    B(0.46, 0.08, 0.46, own, 0, 1.66);
  } else if (L === 8) { // Wolkenkratzer
    B(0.5, 1.0, 0.5, winMat(1));
    B(0.4, 0.8, 0.4, winMat(0.8), 0, 1.0);
    B(0.3, 0.6, 0.3, winMat(0.6), 0, 1.8);
    B(0.32, 0.05, 0.32, own, 0, 2.4);
    g.add(mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.5, 6), M.gold, 0, 2.7, 0));
  } else if (L === 9) { // Konzernzentrale
    B(0.84, 0.18, 0.52, own);
    B(0.3, 1.8, 0.34, winMat(1.8), -0.2, 0.18);
    B(0.3, 1.45, 0.34, winMat(1.45), 0.2, 0.18);
    B(0.14, 0.12, 0.2, own, 0, 1.2);
    B(0.34, 0.06, 0.38, own, -0.2, 1.98);
    B(0.34, 0.06, 0.38, own, 0.2, 1.63);
  } else if (L === 10) { // Arkologie
    g.add(mesh(new THREE.CylinderGeometry(0.05, 0.42, 2.2, 6), M.glass, 0, 1.1, 0));
    for (let k = 0; k < 3; k++) {
      const ring = mesh(new THREE.TorusGeometry(0.38 - k * 0.11, 0.025, 8, 24), own, 0, 0.35 + k * 0.6, 0);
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
    g.add(mesh(new THREE.CylinderGeometry(0.4, 0.42, 0.08, 16), own, 0, 0.04, 0));
  }
  return g;
}

// Haus mit Satteldach, Schornstein, Tür und Fenstern
function houseModel(color) {
  const g = new THREE.Group();
  g.add(mesh(G.houseBody, M.wall, 0, 0.06, 0));
  const roof = mesh(G.roof, ownerMat(color), 0, 0.12, 0);
  roof.rotation.y = PI / 2;
  g.add(roof);
  g.add(mesh(G.chimney, M.brick, 0.045, 0.18, -0.03));
  const door = mesh(G.door, M.brown, 0, 0.033, 0.0755);
  door.castShadow = false;
  g.add(door);
  for (const x of [-0.05, 0.05]) {
    const w = mesh(G.win, M.glass, x, 0.075, 0.0755);
    w.castShadow = false;
    g.add(w);
  }
  return g;
}

// Hotel wird mit der Stadtgröße prächtiger
const HOTEL_TOWER = [5, 5, 7, 8, 9, 10];
function hotelModel(cityLevel, color) {
  const i = cityLevel - 1;
  if (i >= HOTEL_TOWER.length) return towerModel(10 + (i - HOTEL_TOWER.length + 1), color);
  const g = towerModel(HOTEL_TOWER[i], color);
  if (i === 1) g.add(mesh(new THREE.SphereGeometry(0.16, 20, 10, 0, PI * 2, 0, PI / 2), M.gold, 0, 1.0, 0));
  return g;
}

function propertyModel(level, color, cityLevel) {
  if (level >= 5) return hotelModel(cityLevel, color);
  const g = new THREE.Group();
  for (let k = 0; k < level; k++) {
    const h = houseModel(color);
    h.position.x = (k - (level - 1) / 2) * 0.215;
    g.add(h);
  }
  return g;
}

// Besitz-Fähnchen
function flagModel(color) {
  const g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(0.01, 0.012, 0.44, 8), M.chrome, 0, 0.22, 0));
  g.add(mesh(new THREE.SphereGeometry(0.022, 10, 8), M.gold, 0, 0.45, 0));
  const geo = new THREE.PlaneGeometry(0.22, 0.13, 6, 1);
  const pos = geo.attributes.position;
  for (let k = 0; k < pos.count; k++) pos.setZ(k, Math.sin((pos.getX(k) + 0.11) * 18) * 0.015);
  geo.computeVertexNormals();
  const cloth = mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 0.6, side: THREE.DoubleSide }), 0.115, 0.36, 0);
  g.add(cloth);
  g.add(mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.025, 16), ownerMat(color), 0, 0.012, 0));
  return g;
}

// Charakter (sitzend, schaut nach +z). Teile für Animationen liegen in userData
function characterModel(c, seated = true) {
  const g = new THREE.Group();
  const robot = c.hat === 'antenna';
  const skin = robot ? M.metal : std(c.skin, 0.55);
  const outfit = std(c.outfit, 0.62);
  const dark = std(shade(c.outfit, -0.22), 0.6);
  const accent = ownerMat(c.color);
  const body = new THREE.Group();
  g.add(body);
  // Rumpf
  const torso = cap(0.34, 0.34, outfit, 0, 0.52, 0);
  torso.scale.set(1, 1, 0.82);
  body.add(torso);
  // Beine
  if (seated) {
    for (const sx of [-0.15, 0.15]) {
      const thigh = cap(0.115, 0.36, outfit, sx, 0.1, 0.28);
      thigh.rotation.x = PI / 2;
      body.add(thigh);
      body.add(cap(0.1, 0.34, dark, sx, -0.2, 0.52));
      body.add(rbox(0.19, 0.11, 0.32, M.shoe, sx, -0.47, 0.6, 0.05));
    }
  } else {
    for (const sx of [-0.14, 0.14]) {
      body.add(cap(0.11, 0.24, dark, sx, -0.12, 0));
      body.add(rbox(0.18, 0.1, 0.28, M.shoe, sx, -0.32, 0.05, 0.04));
    }
  }
  // Kopf
  const head = new THREE.Group();
  head.position.y = 1.2;
  body.add(head);
  const eyes = [];
  if (robot) {
    head.add(rbox(0.6, 0.52, 0.54, M.metal, 0, 0, 0, 0.12));
    head.add(rbox(0.46, 0.2, 0.02, M.black, 0, 0.04, 0.27, 0.01));
    for (const ex of [-0.11, 0.11]) {
      const e = mesh(new THREE.SphereGeometry(0.05, 14, 10), ownerMat('#7cf3ff', true), ex, 0.04, 0.285);
      head.add(e);
      eyes.push(e);
    }
    head.add(rbox(0.2, 0.03, 0.02, ownerMat('#7cf3ff', true), 0, -0.14, 0.275, 0.01));
  } else {
    head.add(mesh(new THREE.SphereGeometry(0.34, 28, 20), skin));
    for (const ex of [-0.12, 0.12]) {
      const eg = new THREE.Group();
      eg.position.set(ex, 0.05, 0.27);
      const sc = mesh(new THREE.SphereGeometry(0.072, 16, 12), M.sclera);
      sc.scale.z = 0.6;
      eg.add(sc);
      eg.add(mesh(new THREE.SphereGeometry(0.042, 14, 10), M.eye, 0, -0.005, 0.035));
      eg.add(mesh(new THREE.SphereGeometry(0.012, 8, 6), M.shine, 0.014, 0.012, 0.072));
      head.add(eg);
      eyes.push(eg);
      const brow = rbox(0.1, 0.022, 0.03, M.eye, ex, 0.15, 0.3, 0.01);
      brow.rotation.z = ex > 0 ? -0.12 : 0.12;
      head.add(brow);
      const cheek = new THREE.Mesh(new THREE.CircleGeometry(0.055, 16), M.cheek);
      cheek.position.set(ex * 1.55, -0.07, 0.29);
      cheek.rotation.y = ex > 0 ? 0.55 : -0.55;
      head.add(cheek);
    }
    head.add(mesh(new THREE.SphereGeometry(0.05, 12, 10), std(shade(c.skin, -0.06), 0.55), 0, -0.02, 0.335));
    const mouth = mesh(new THREE.TorusGeometry(0.075, 0.015, 8, 16, PI), M.eye, 0, -0.11, 0.3);
    mouth.rotation.z = PI;
    head.add(mouth);
  }
  // Kopfbedeckung & Accessoires
  const hatMat = (col, r = 0.5) => std(col, r);
  switch (c.hat) {
    case 'hair': {
      head.add(mesh(new THREE.SphereGeometry(0.355, 24, 14, 0, PI * 2, 0, PI / 2.15), hatMat('#3b2a1e', 0.7), 0, 0.03, -0.03));
      body.add(rbox(0.2, 0.12, 0.05, M.white, 0, 0.92, 0.25, 0.03));
      const tie = rbox(0.08, 0.36, 0.03, accent, 0, 0.7, 0.29, 0.02);
      tie.rotation.x = -0.12;
      body.add(tie);
      break;
    }
    case 'hardhat':
      head.add(mesh(new THREE.SphereGeometry(0.37, 24, 14, 0, PI * 2, 0, PI / 2), hatMat('#ffd60a', 0.35), 0, 0.08, 0));
      head.add(mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.03, 28), hatMat('#ffd60a', 0.35), 0, 0.09, 0.05));
      head.add(rbox(0.08, 0.06, 0.28, hatMat('#e0b800', 0.4), 0, 0.42, 0.02, 0.02));
      body.add(rbox(0.5, 0.06, 0.03, std(0xd8ff3a, 0.4, { emissive: 0x334400, emissiveIntensity: 0.5 }), 0, 0.62, 0.3, 0.02));
      break;
    case 'bun':
      head.add(mesh(new THREE.SphereGeometry(0.355, 24, 14, 0, PI * 2, 0, PI / 2.3), hatMat('#dcdcdc', 0.8), 0, 0.03, -0.03));
      head.add(mesh(new THREE.SphereGeometry(0.15, 16, 12), hatMat('#dcdcdc', 0.8), 0, 0.37, -0.12));
      for (const ex of [-0.12, 0.12]) {
        const r = mesh(new THREE.TorusGeometry(0.075, 0.012, 8, 18), M.gold, ex, 0.05, 0.31);
        head.add(r);
      }
      addR(head, mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.08, 6), M.gold, 0, 0.06, 0.32), 0, 0, PI / 2);
      addR(body, mesh(new THREE.TorusGeometry(0.3, 0.035, 8, 24, PI), std(0xffffff, 0.3), 0, 0.86, 0.04), -PI / 2 + 0.3, 0, PI);
      break;
    case 'antenna':
      head.add(mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.3, 6), M.chrome, 0, 0.4, 0));
      head.add(mesh(new THREE.SphereGeometry(0.06, 12, 8), ownerMat('#ff006e', true), 0, 0.56, 0));
      for (const ex of [-0.32, 0.32]) addR(head, mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.05, 14), M.chrome, ex, 0, 0), 0, 0, PI / 2);
      body.add(rbox(0.24, 0.18, 0.04, ownerMat(c.color, true), 0, 0.62, 0.29, 0.03));
      break;
    case 'helmet':
      head.add(mesh(new THREE.SphereGeometry(0.45, 28, 20), M.visor));
      addR(head, mesh(new THREE.TorusGeometry(0.4, 0.05, 10, 28), M.white, 0, -0.26, 0), PI / 2, 0, 0);
      body.add(rbox(0.28, 0.2, 0.05, accent, 0, 0.66, 0.29, 0.03));
      body.add(rbox(0.36, 0.5, 0.22, M.white, 0, 0.6, -0.34, 0.08));
      break;
    case 'chef':
      head.add(mesh(new THREE.CylinderGeometry(0.27, 0.25, 0.3, 20), M.white, 0, 0.36, 0));
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * PI * 2;
        head.add(mesh(new THREE.SphereGeometry(0.16, 14, 10), M.white, Math.cos(a) * 0.15, 0.56, Math.sin(a) * 0.15));
      }
      head.add(mesh(new THREE.SphereGeometry(0.17, 14, 10), M.white, 0, 0.62, 0));
      body.add(rbox(0.5, 0.06, 0.04, accent, 0, 0.95, 0.24, 0.02));
      break;
    case 'pirate': {
      const hat = mesh(new THREE.ConeGeometry(0.48, 0.34, 3), M.black, 0, 0.36, 0);
      hat.rotation.y = PI;
      hat.scale.set(1, 1, 0.72);
      head.add(hat);
      head.add(mesh(new THREE.SphereGeometry(0.05, 10, 8), M.white, 0, 0.42, 0.2));
      addR(head, mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.02, 14), M.black, 0.12, 0.05, 0.31), PI / 2, 0, 0);
      addR(head, mesh(new THREE.TorusGeometry(0.33, 0.01, 6, 30), M.black, 0, 0.12, 0), PI / 2 - 0.4, 0, 0);
      const beard = mesh(new THREE.SphereGeometry(0.22, 16, 12, 0, PI * 2, PI / 2, PI / 2), hatMat('#4a2b12', 0.9), 0, -0.08, 0.1);
      head.add(beard);
      break;
    }
    case 'ears':
      for (const ex of [-0.2, 0.2]) {
        const ear = mesh(new THREE.ConeGeometry(0.12, 0.24, 4), skin, ex, 0.3, 0);
        ear.rotation.z = ex > 0 ? -0.25 : 0.25;
        head.add(ear);
        addR(head, mesh(new THREE.ConeGeometry(0.06, 0.14, 4), ownerMat('#ffb4c2'), ex * 0.98, 0.29, 0.04), 0, 0, ex > 0 ? -0.25 : 0.25);
        for (const wy of [-0.04, -0.08]) {
          const w = rbox(0.18, 0.008, 0.008, M.eye, ex * 1.1, wy, 0.3, 0.003);
          w.rotation.z = (ex > 0 ? 1 : -1) * (wy + 0.06) * 3;
          head.add(w);
        }
      }
      head.children.forEach((ch) => { if (ch.geometry && ch.geometry.type === 'SphereGeometry' && Math.abs(ch.position.z - 0.335) < 0.001) ch.material = ownerMat('#ff8fab'); });
      break;
    default:
      break;
  }
  // Arme (Drehpunkt an der Schulter)
  const arm = (side) => {
    const a = new THREE.Group();
    a.position.set(side * 0.38, 0.8, 0);
    a.add(cap(0.085, 0.36, outfit, 0, -0.25, 0));
    a.add(mesh(new THREE.SphereGeometry(0.1, 14, 10), skin, 0, -0.5, 0));
    body.add(a);
    return a;
  };
  const armL = arm(-1);
  const armR = arm(1);
  g.userData = { body, head, armL, armR, eyes };
  return g;
}

// Chefsessel in Spielerfarbe
function chairModel(color) {
  const g = new THREE.Group();
  const leather = std(shade(color, -0.32), 0.45);
  const frame = M.black;
  g.add(rbox(1.05, 0.2, 0.95, leather, 0, -0.1, 0.05, 0.08));
  const back = rbox(1.05, 1.3, 0.2, leather, 0, 0.66, -0.44, 0.09);
  back.rotation.x = -0.1;
  g.add(back);
  for (const sx of [-0.57, 0.57]) {
    g.add(rbox(0.12, 0.07, 0.68, frame, sx, 0.34, 0.06, 0.03));
    g.add(rbox(0.06, 0.34, 0.06, frame, sx, 0.15, 0.05, 0.02));
  }
  g.add(mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.5, 12), M.chrome, 0, -0.45, 0));
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * PI * 2;
    const spoke = rbox(0.5, 0.05, 0.08, frame, Math.cos(a) * 0.25, -0.7, Math.sin(a) * 0.25, 0.02);
    spoke.rotation.y = -a;
    g.add(spoke);
    g.add(mesh(new THREE.SphereGeometry(0.045, 10, 8), frame, Math.cos(a) * 0.48, -0.73, Math.sin(a) * 0.48));
  }
  return g;
}

// Spielfigur: Mini-Charakter auf einem Sockel
function tokenModel(c, color) {
  const g = new THREE.Group();
  const prof = [[0, 0], [0.2, 0], [0.21, 0.02], [0.19, 0.04], [0.14, 0.06], [0.13, 0.08], [0, 0.08]].map(([x, y]) => new THREE.Vector2(x, y));
  g.add(mesh(new THREE.LatheGeometry(prof, 32), M.gold));
  g.add(mesh(new THREE.CylinderGeometry(0.135, 0.135, 0.02, 32), ownerMat(color), 0, 0.085, 0));
  const fig = characterModel(c, false);
  fig.scale.setScalar(0.28);
  fig.position.y = 0.19;
  g.add(fig);
  g.userData = fig.userData;
  g.scale.setScalar(1.2);
  return g;
}

function textSprite(text, color = '#ffffff', size = 64) {
  const c = canvas(512, 128);
  const g = c.getContext('2d');
  g.font = `900 ${size}px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 10;
  g.strokeStyle = 'rgba(0,0,0,.7)';
  g.lineJoin = 'round';
  g.strokeText(text, 256, 64);
  g.fillStyle = color;
  g.fillText(text, 256, 64);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex(c), depthTest: false, transparent: true }));
  sp.scale.set(2, 0.5, 1);
  sp.renderOrder = 12;
  return sp;
}

// Namensschild mit Bargeld über jedem Charakter
function drawBadge(c, p, cash) {
  const g = c.getContext('2d');
  g.clearRect(0, 0, c.width, c.height);
  roundRect(g, 6, 6, 500, 116, 58);
  g.fillStyle = 'rgba(16,22,31,.86)';
  g.fill();
  g.lineWidth = 6;
  g.strokeStyle = p.color;
  g.stroke();
  g.fillStyle = p.color;
  g.beginPath(); g.arc(64, 64, 44, 0, PI * 2); g.fill();
  g.fillStyle = '#fff';
  g.beginPath(); g.arc(64, 64, 38, 0, PI * 2); g.fill();
  g.font = `52px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(p.emoji, 64, 68);
  g.textAlign = 'left';
  g.fillStyle = '#e9eef5';
  g.font = `700 34px ${FONT}`;
  g.fillText(p.short, 126, 42);
  g.fillStyle = p.bankrupt ? '#ff6b70' : '#ffd27a';
  g.font = `800 44px ${FONT}`;
  g.fillText(p.bankrupt ? 'PLEITE' : `${cash} €`, 126, 88);
}

function plateSprite(emoji, color) {
  const c = canvas(128, 128);
  const g = c.getContext('2d');
  g.fillStyle = color;
  g.beginPath(); g.arc(64, 64, 58, 0, PI * 2); g.fill();
  g.fillStyle = '#ffffff';
  g.beginPath(); g.arc(64, 64, 48, 0, PI * 2); g.fill();
  g.font = `64px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(emoji, 64, 68);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex(c), depthTest: false, transparent: true }));
  sp.scale.set(0.42, 0.42, 1);
  sp.renderOrder = 10;
  return sp;
}

// Besitzkarte (Vorderseite mit Farbband und Name, Rückseite „beliehen“)
function deedMaterials(fi) {
  if (M.deedCache[fi]) return M.deedCache[fi];
  const f = FIELDS[fi];
  const col = GROUPS[f.group].color;
  const c = canvas(176, 240);
  const g = c.getContext('2d');
  g.fillStyle = '#fffaf0';
  g.fillRect(0, 0, 176, 240);
  g.strokeStyle = '#1b2230';
  g.lineWidth = 4;
  g.strokeRect(8, 8, 160, 224);
  g.fillStyle = col;
  g.fillRect(14, 14, 148, 64);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = isDark(col) ? '#ffffff' : '#1b2230';
  g.font = `700 13px ${FONT}`;
  g.fillText(f.type === 'street' ? 'BESITZURKUNDE' : GROUPS[f.group].name.toUpperCase(), 88, 34);
  if (f.icon) { g.font = `30px ${FONT}`; g.fillText(f.icon, 88, 60); }
  g.fillStyle = '#1b2230';
  g.font = `800 20px ${FONT}`;
  wrapText(g, f.name.toUpperCase(), 140).slice(0, 3).forEach((l, k, a) => g.fillText(l, 88, 130 + k * 24 - (a.length - 1) * 12));
  g.strokeStyle = 'rgba(27,34,48,.25)';
  g.lineWidth = 2;
  for (let k = 0; k < 3; k++) { g.beginPath(); g.moveTo(30, 182 + k * 14); g.lineTo(146, 182 + k * 14); g.stroke(); }
  const front = new THREE.MeshStandardMaterial({ map: tex(c), roughness: 0.6 });
  const bc = canvas(176, 240);
  const b = bc.getContext('2d');
  b.fillStyle = '#5a616d';
  b.fillRect(0, 0, 176, 240);
  b.strokeStyle = 'rgba(255,255,255,.12)';
  b.lineWidth = 8;
  for (let k = -240; k < 240; k += 22) { b.beginPath(); b.moveTo(k, 0); b.lineTo(k + 240, 240); b.stroke(); }
  b.fillStyle = col;
  b.fillRect(14, 14, 148, 18);
  b.fillStyle = '#fff';
  b.font = `800 22px ${FONT}`;
  b.textAlign = 'center';
  b.fillText('BELIEHEN', 88, 128);
  const back = new THREE.MeshStandardMaterial({ map: tex(bc), roughness: 0.7 });
  const side = std(0xf3efe6, 0.8);
  M.deedCache[fi] = [side, side, front, back, side, side];
  return M.deedCache[fi];
}

const DIE_FACES = [3, 4, 1, 6, 2, 5]; // +x, -x, +y, -y, +z, -z
const DIE_TOP = {
  1: [0, 0, 0], 6: [PI, 0, 0], 3: [0, 0, PI / 2], 4: [0, 0, -PI / 2], 2: [-PI / 2, 0, 0], 5: [PI / 2, 0, 0],
};
const PIP = { 1: [[1, 1]], 2: [[0, 0], [2, 2]], 3: [[0, 0], [1, 1], [2, 2]], 4: [[0, 0], [2, 0], [0, 2], [2, 2]], 5: [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]], 6: [[0, 0], [2, 0], [0, 1], [2, 1], [0, 2], [2, 2]] };

function dieMaterials() {
  return DIE_FACES.map((v) => {
    const c = canvas(256, 256);
    const g = c.getContext('2d');
    g.fillStyle = '#fbfbfd';
    g.fillRect(0, 0, 256, 256);
    for (const [x, y] of PIP[v]) {
      const cx = 56 + x * 72;
      const cy = 56 + y * 72;
      const r = v === 1 ? 32 : 22;
      const grd = g.createRadialGradient(cx - r * 0.3, cy - r * 0.3, 1, cx, cy, r);
      grd.addColorStop(0, v === 1 ? '#ff6b6b' : '#525c70');
      grd.addColorStop(1, v === 1 ? '#b3171f' : '#0e131b');
      g.fillStyle = grd;
      g.beginPath();
      g.arc(cx, cy, r, 0, PI * 2);
      g.fill();
    }
    return new THREE.MeshStandardMaterial({ map: tex(c), roughness: 0.25 });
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
    this.flying = [];
    this.floats = [];
    this.seats = [];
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
    // Beschriftungen neu zeichnen, sobald die Schrift geladen ist
    if (document.fonts && document.fonts.load) {
      Promise.all([document.fonts.load(`700 40px ${FONT}`), document.fonts.load(`800 40px ${SERIF}`)]).then(() => {
        M.deedCache = {};
        this.centerKey = '';
        this.seats.forEach((st) => { st.deedKey = ''; st.badgeKey = ''; });
        if (this.g && this.tokens) this.sync(true);
      }).catch(() => {});
    }
  }

  get g() { return this.app.game; }

  initScene() {
    const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.0;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.setClearColor(0x000000, 0);
    this.container.prepend(r.domElement);
    this.renderer = r;

    const s = new THREE.Scene();
    s.fog = new THREE.Fog(0x141c27, 30, 62);
    const pm = new THREE.PMREMGenerator(r);
    s.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    s.environmentIntensity = 0.55;
    this.scene = s;

    const cam = new THREE.PerspectiveCamera(40, 1, 0.1, 200);
    cam.position.set(0, 16, 16);
    this.camera = cam;

    const ctl = new OrbitControls(cam, r.domElement);
    ctl.target.set(0, 0, 0);
    ctl.maxPolarAngle = PI * 0.46;
    ctl.minDistance = 3;
    ctl.maxDistance = 42;
    ctl.enablePan = true;
    ctl.update();
    this.controls = ctl;

    s.add(new THREE.HemisphereLight(0xe6eeff, 0x3a2614, 0.55));
    const sun = new THREE.DirectionalLight(0xfff4e6, 2.3);
    sun.position.set(7, 18, 9);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = -13; sc.right = 13; sc.top = 13; sc.bottom = -13; sc.near = 2; sc.far = 50;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.02;
    sun.shadow.radius = 4;
    s.add(sun);
    const fill = new THREE.DirectionalLight(0x9db7ff, 0.45);
    fill.position.set(-10, 8, -8);
    s.add(fill);
    // warmes Licht über dem Tisch
    const lamp = new THREE.PointLight(0xffd9a0, 18, 26, 1.6);
    lamp.position.set(0, 9, 0);
    s.add(lamp);

    // Boden mit weichem Rand
    const fc = canvas(512, 512);
    const fg = fc.getContext('2d');
    const grd = fg.createRadialGradient(256, 256, 30, 256, 256, 256);
    grd.addColorStop(0, 'rgba(70,50,36,1)');
    grd.addColorStop(0.55, 'rgba(40,30,24,.9)');
    grd.addColorStop(1, 'rgba(20,28,39,0)');
    fg.fillStyle = grd;
    fg.fillRect(0, 0, 512, 512);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(30, 64), new THREE.MeshStandardMaterial({ map: tex(fc), transparent: true, roughness: 0.95, depthWrite: false }));
    floor.rotation.x = -PI / 2;
    floor.position.y = FLOOR_Y;
    floor.receiveShadow = true;
    s.add(floor);

    // Tisch: Holzplatte, Zarge und Beine
    const top = rbox(TABLE_HALF * 2, 0.22, TABLE_HALF * 2, M.tableWood, 0, TABLE_Y - 0.11, 0, 0.45);
    top.castShadow = false;
    s.add(top);
    s.add(rbox(TABLE_HALF * 2 - 1, 0.3, TABLE_HALF * 2 - 1, M.legWood, 0, TABLE_Y - 0.37, 0, 0.1));
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      s.add(mesh(new THREE.CylinderGeometry(0.26, 0.2, FLOOR_Y - TABLE_Y + 0.5, 16), M.legWood, x * (TABLE_HALF - 0.9), (TABLE_Y - 0.5 + FLOOR_Y) / 2, z * (TABLE_HALF - 0.9)));
    }
    // Brettsockel: lackierter Rahmen mit Goldkante
    const fw = HALF * 2 + 0.6;
    s.add(rbox(fw, -TABLE_Y, fw, M.lacquer, 0, TABLE_Y / 2, 0, 0.12));
    const trim = HALF + 0.17;
    for (const [w, d, x, z] of [[fw - 0.2, 0.04, 0, trim], [fw - 0.2, 0.04, 0, -trim], [0.04, fw - 0.2, trim, 0], [0.04, fw - 0.2, -trim, 0]]) {
      s.add(mesh(new THREE.BoxGeometry(w, 0.012, d), M.gold, x, 0.006, z));
    }
  }

  buildBoard() {
    this.tiles = [];
    this.pickables = [];
    FIELDS.forEach((f, i) => {
      const t = tileInfo(i);
      const grp = new THREE.Group();
      grp.position.set(t.x, 0, t.z);
      grp.rotation.y = t.rot;
      const box = rbox(t.w - 0.05, TILE_H, t.d - 0.05, M.tile, 0, TILE_H / 2, 0, 0.025);
      box.userData.fi = i;
      grp.add(box);
      this.pickables.push(box);
      // Beschriftung
      const cw = 256;
      const ch = Math.round(256 * (t.d / t.w));
      const cv = canvas(cw, ch);
      const tx = tex(cv);
      const label = new THREE.Mesh(new THREE.PlaneGeometry(t.w - 0.08, t.d - 0.08), new THREE.MeshStandardMaterial({ map: tx, roughness: 0.8 }));
      label.rotation.x = -PI / 2;
      label.position.y = TILE_H + 0.002;
      label.receiveShadow = true;
      label.userData.fi = i;
      grp.add(label);
      this.pickables.push(label);
      // Farbband
      let band = null;
      if (f.type === 'street') {
        band = rbox(t.w - 0.08, 0.05, 0.34, new THREE.MeshStandardMaterial({ color: GROUPS[f.group].color, roughness: 0.4, emissive: GROUPS[f.group].color, emissiveIntensity: 0 }), 0, TILE_H + 0.025, -t.d / 2 + 0.21, 0.015);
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
    const plate = mesh(new THREE.BoxGeometry(size, 0.06, size), [M.tile, M.tile, new THREE.MeshStandardMaterial({ map: this.centerTex, roughness: 0.85 }), M.tile, M.tile, M.tile], 0, 0.03, 0);
    this.scene.add(plate);
    this.centerKey = '';
    // Kartenstapel
    const deck = (x, z, rot, color, icon, name) => {
      const c = canvas(256, 384);
      const g = c.getContext('2d');
      g.fillStyle = color; g.fillRect(0, 0, 256, 384);
      g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 8; roundRect(g, 16, 16, 224, 352, 18); g.stroke();
      g.font = `110px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff';
      g.fillText(icon, 128, 165);
      g.font = `800 ${name.length > 8 ? 26 : 36}px ${FONT}`; g.fillText(name, 128, 300);
      const topMat = new THREE.MeshStandardMaterial({ map: tex(c), roughness: 0.5 });
      const side = std(0xf4f1ea, 0.8);
      const m = mesh(new RoundedBoxGeometry(1.1, 0.26, 1.65, 2, 0.05), [side, side, topMat, side, side, side], x, 0.06 + 0.13, z);
      m.rotation.y = rot;
      this.scene.add(m);
      return m;
    };
    this.decks = {
      chance: deck(-2.4, 2.2, PI / 4, '#e76f51', '❓', 'CHANCE'),
      event: deck(2.4, -2.2, PI / 4 + PI, '#3a86ff', '📰', 'STADTEREIGNIS'),
    };
    // Bank: Säulengebäude mit Treppe
    const bank = new THREE.Group();
    bank.position.copy(BANK_POS);
    bank.rotation.y = -PI / 4;
    bank.add(rbox(1.25, 0.06, 0.95, M.wall, 0, 0.03, 0.02, 0.02));
    bank.add(rbox(1.15, 0.06, 0.85, M.wall, 0, 0.09, 0.02, 0.02));
    for (let k = 0; k < 5; k++) {
      const x = -0.44 + k * 0.22;
      bank.add(mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.42, 14), M.wall, x, 0.33, 0.3));
      bank.add(mesh(new THREE.BoxGeometry(0.11, 0.03, 0.11), M.wall, x, 0.555, 0.3));
    }
    bank.add(rbox(0.95, 0.46, 0.45, M.wall, 0, 0.35, -0.1, 0.02));
    bank.add(mesh(new THREE.BoxGeometry(0.22, 0.28, 0.01), M.brown, 0, 0.26, 0.126));
    bank.add(rbox(1.15, 0.08, 0.85, M.wall, 0, 0.61, 0.02, 0.02));
    const tri = new THREE.Shape();
    tri.moveTo(-0.6, 0);
    tri.lineTo(0.6, 0);
    tri.lineTo(0, 0.26);
    tri.closePath();
    const pedGeo = new THREE.ExtrudeGeometry(tri, { depth: 0.8, bevelEnabled: false });
    pedGeo.translate(0, 0, -0.38);
    bank.add(mesh(pedGeo, M.wall, 0, 0.65, 0));
    bank.add(mesh(new THREE.BoxGeometry(0.5, 0.06, 0.02), M.gold, 0, 0.61, 0.44));
    this.scene.add(bank);
    const bankLabel = textSprite('BANK', '#ffd27a', 52);
    bankLabel.position.copy(BANK_POS).add(new THREE.Vector3(0, 1.3, 0));
    bankLabel.scale.set(1.4, 0.35, 1);
    this.scene.add(bankLabel);
    // Stadtfest-Topf: goldene Schale, Münzen wachsen mit dem Inhalt
    this.pot = new THREE.Group();
    this.pot.position.copy(POT_POS);
    const bowl = [[0, 0], [0.42, 0], [0.56, 0.04], [0.66, 0.14], [0.68, 0.17], [0.64, 0.16], [0.5, 0.08], [0, 0.06]].map(([x, y]) => new THREE.Vector2(x, y));
    this.potBowl = mesh(new THREE.LatheGeometry(bowl, 40), M.gold);
    this.pot.add(this.potBowl);
    this.potCoins = new THREE.Group();
    this.potCoins.position.y = 0.06;
    this.pot.add(this.potCoins);
    this.coinGeo = G.coin;
    this.scene.add(this.pot);
    this.potLabel = textSprite('Topf', '#ffd27a', 48);
    this.potLabel.position.copy(POT_POS).add(new THREE.Vector3(0, 1.05, 0));
    this.potLabel.scale.set(1.6, 0.4, 1);
    this.scene.add(this.potLabel);
    this.potKey = '';
  }

  drawCenter() {
    const s = this.g.s;
    const key = `${s.level}|${s.cityName}`;
    if (key === this.centerKey) return;
    this.centerKey = key;
    const c = this.centerCv;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(512, 470, 60, 512, 512, 720);
    grd.addColorStop(0, '#fbf7ee');
    grd.addColorStop(1, '#e8dec7');
    g.fillStyle = grd;
    g.fillRect(0, 0, 1024, 1024);
    g.strokeStyle = 'rgba(27,34,48,.18)';
    g.lineWidth = 3;
    roundRect(g, 34, 34, 956, 956, 26);
    g.stroke();
    // feines Rautenmuster
    g.strokeStyle = 'rgba(27,34,48,.035)';
    g.lineWidth = 2;
    for (let k = -1024; k < 2048; k += 48) {
      g.beginPath(); g.moveTo(k, 0); g.lineTo(k + 1024, 1024); g.stroke();
      g.beginPath(); g.moveTo(k, 1024); g.lineTo(k + 1024, 0); g.stroke();
    }
    g.save();
    g.translate(512, 512);
    g.rotate(-PI / 4);
    g.fillStyle = 'rgba(13,34,64,.25)';
    roundRect(g, -452, -78, 920, 150, 14);
    g.fill();
    g.fillStyle = '#17365f';
    roundRect(g, -460, -92, 920, 150, 14);
    g.fill();
    g.textBaseline = 'middle';
    g.font = `800 112px ${SERIF}`;
    const w1 = g.measureText('Business').width;
    const w2 = g.measureText('City').width;
    g.textAlign = 'left';
    g.fillStyle = '#ffffff';
    g.fillText('Business', -(w1 + w2) / 2, -20);
    g.fillStyle = '#f5b642';
    g.fillText('City', -(w1 + w2) / 2 + w1, -20);
    g.textAlign = 'center';
    g.font = `italic 600 44px ${SERIF}`;
    g.fillStyle = '#1b2230';
    g.fillText(`Stadt ${s.level} · ${s.cityName}`, 0, 118);
    g.font = `700 34px ${FONT}`;
    g.fillStyle = '#9c6644';
    g.fillText(`${citySize(s.level)} · Preise ×${short(s.mult)}`.toUpperCase(), 0, 172);
    g.restore();
    this.centerTex.needsUpdate = true;
  }

  buildDice() {
    const mats = dieMaterials();
    const geo = new RoundedBoxGeometry(0.42, 0.42, 0.42, 4, 0.07);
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
    const kindCol = { good: '#2fbf7f', bad: '#e5485f', neutral: '#5b8cff', choice: '#f4a261' }[c.kind] || '#5b8cff';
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
    g.fillText(`${p.emoji} ${p.short}`, 256, 205);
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
    g.fillText({ good: 'GLÜCK GEHABT', bad: 'PECH GEHABT', neutral: 'FÜR ALLE', choice: 'ENTSCHEIDE!' }[c.kind] || '', 256, 712);
    this.cardTex.needsUpdate = true;
    this.cardBack.material.color.set(deckCol);
  }

  // ---------- Tokens ----------
  attach(game) {
    if (this.tokens) this.tokens.forEach((t) => { this.scene.remove(t.grp); this.scene.remove(t.ring); this.scene.remove(t.plate); });
    this.seats.forEach((st) => this.scene.remove(st.grp));
    this.flying.forEach((f) => this.scene.remove(f.m));
    this.floats.forEach((f) => this.scene.remove(f.sp));
    this.flying = [];
    this.floats = [];
    const charOf = (p) => CHARACTERS.find((c) => c.id === p.char) || CHARACTERS[0];
    this.tokens = game.P.map((p, i) => {
      const grp = tokenModel(charOf(p), p.color);
      this.scene.add(grp);
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.3, 32), new THREE.MeshBasicMaterial({ color: p.color, transparent: true, opacity: 0.9, side: THREE.DoubleSide }));
      ring.rotation.x = -PI / 2;
      this.scene.add(ring);
      const plate = plateSprite(p.emoji, p.color);
      this.scene.add(plate);
      grp.position.copy(this.restPos(i, p.pos));
      return { grp, ring, plate, anim: null, fi: p.pos };
    });
    // Charaktere sitzen an ihrer Brettseite, ihr Besitz liegt vor ihnen auf dem Tisch
    this.seats = game.P.map((p, i) => {
      const grp = new THREE.Group();
      const pos = seatPos(i);
      grp.position.set(pos.x, 0, pos.z);
      grp.rotation.y = Math.atan2(-pos.x, -pos.z);
      const chair = chairModel(p.color);
      chair.position.y = SEAT_Y;
      chair.scale.setScalar(FIG_SCALE * 0.86);
      grp.add(chair);
      const fig = characterModel(charOf(p), true);
      fig.position.set(0, SEAT_Y + 0.02, 0.05);
      fig.scale.setScalar(FIG_SCALE);
      grp.add(fig);
      const deeds = new THREE.Group();
      deeds.position.set(0, TABLE_Y + 0.007, DEED_Z);
      grp.add(deeds);
      const stack = new THREE.Group();
      stack.position.copy(CASH_LOCAL);
      grp.add(stack);
      const bc = canvas(512, 128);
      const badge = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex(bc), depthTest: false, transparent: true }));
      badge.position.set(0, SEAT_Y + 2.75, 0);
      badge.scale.set(2.5, 0.625, 1);
      badge.renderOrder = 11;
      grp.add(badge);
      this.scene.add(grp);
      return { grp, fig, stack, stackKey: '', deeds, deedKey: '', badge, bc, badgeKey: '', mood: 'idle', moodUntil: 0, fall: p.bankrupt ? 1 : 0, falling: p.bankrupt, blink: 2 + Math.random() * 3 };
    });
    this.tiles.forEach((t) => { t.key = ''; t.bkey = ''; });
    this.centerKey = '';
    this.potKey = '';
    this.card.g.visible = false;
    game.on((type, d) => this.onEvent(type, d));
    this.shot = { type: 'overview' };
    this.sync(true);
  }

  // Ankerpunkt für Geldflüsse: Spieler-Sitz, Bank oder Topf
  anchor(who) {
    if (typeof who === 'number') {
      const st = this.seats[who];
      if (st) return st.grp.localToWorld(CASH_LOCAL.clone().add(new THREE.Vector3(0, 0.15, 0)));
    }
    if (who === 'pot') return POT_POS.clone().setY(0.4);
    return BANK_POS.clone().setY(0.5);
  }

  moneyFlow(d) {
    if (!this.visible || document.hidden) return;
    const from = this.anchor(d.from);
    const to = this.anchor(d.to);
    const rel = d.amount / this.g.mult;
    const n = Math.max(1, Math.min(7, Math.round(Math.log10(Math.max(10, rel)) * 2 - 1)));
    const big = rel >= 1000;
    for (let k = 0; k < n; k++) {
      const m = mesh(G.note, [M.noteSide, M.noteSide, big ? M.noteBig : M.note, M.noteSide, M.noteSide, M.noteSide]);
      m.castShadow = false;
      m.position.copy(from);
      this.scene.add(m);
      this.flying.push({ m, from: from.clone(), to: to.clone(), t: -k * 0.09, dur: 0.9 + Math.random() * 0.2, h: 1.6 + Math.random() * 0.8, spin: (Math.random() - 0.5) * 8 });
    }
    const label = (who, text, col) => {
      const sp = textSprite(text, col, 60);
      sp.position.copy(this.anchor(who)).add(new THREE.Vector3(0, 1.2, 0));
      sp.scale.set(2.2, 0.55, 1);
      this.scene.add(sp);
      this.floats.push({ sp, t: 0, y0: sp.position.y });
    };
    if (typeof d.from === 'number') label(d.from, `−${short(d.amount)} €`, '#ff6b81');
    if (typeof d.to === 'number') setTimeout(() => label(d.to, `+${short(d.amount)} €`, '#4ade80'), 650);
    if (typeof d.to === 'number' && d.amount > this.g.mult * 40) this.mood(d.to, 'happy', 1600);
    if (typeof d.from === 'number' && typeof d.to === 'number' && d.amount > this.g.mult * 40) this.mood(d.from, 'sad', 1600);
  }

  mood(pi, m, ms) {
    const st = this.seats[pi];
    if (!st || this.g.P[pi].bankrupt) return;
    st.mood = m;
    st.moodUntil = performance.now() + ms;
  }

  restPos(pi, fi) {
    const off = [[-0.24, 0.12], [0.24, 0.12], [-0.24, 0.5], [0.24, 0.5]][pi % 4];
    const t = tileInfo(fi);
    if (t.corner) return tileToWorld(fi, off[0] * 1.4, off[1] * 0.9 - 0.1);
    return tileToWorld(fi, off[0], off[1]);
  }

  // ---------- Events ----------
  onEvent(type, d) {
    if (type === 'money') { this.moneyFlow(d); return; }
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
      case 'bankrupt': {
        const delay = this.travelLeft() + 300;
        this.mood(d.pi, 'sad', 1);
        setTimeout(() => { if (this.seats[d.pi]) this.seats[d.pi].falling = true; }, delay);
        if (cine) {
          this.nextShot = null;
          this.schedule({ type: 'seat', pi: d.pi }, 2600, delay);
          this.app.hold(delay + 2400);
        }
        break;
      }
      case 'over': {
        const win = this.g.s.result === 'win';
        if (win) this.mood(0, 'win', 999999);
        if (cine) {
          this.nextShot = null;
          this.schedule(win ? { type: 'seat', pi: 0 } : { type: 'overview', sweep: true }, 6000, this.travelLeft() + 2700);
        }
        break;
      }
      case 'turn':
        if (cine && this.g.P[d.pi].human) this.setShot({ type: 'follow', pi: d.pi });
        break;
      default:
        break;
    }
  }

  setShot(shot, ms = 0) {
    if (this.shotUntil > performance.now() && !ms && (this.shot.type === 'card' || this.shot.type === 'field' || this.shot.type === 'seat')) return; // Aufnahme nicht unterbrechen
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
    this.app.hold(per * steps + 150);
  }

  // Verzögerung bis die ziehende Figur angekommen ist
  travelLeft() {
    return Math.max(0, (this.arrival || 0) - performance.now());
  }

  schedule(shot, ms, delay) {
    const at = performance.now() + delay;
    const cur = this.nextShot;
    const prio = { seat: 4, card: 3, field: 2 };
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

  // Abstand für die Übersicht: ganzer Tisch samt Charakteren im Bild
  overviewDist() {
    const a = this.camera.aspect || 1;
    return (a >= 1 ? 15.5 : 15.5 + (1 - a) * 7) * (this.frameK || 1);
  }

  // Kamera-Voreinstellungen aus dem HUD
  view(kind) {
    const now = performance.now();
    this.userUntil = 0;
    const cam = this.camera.position;
    const az = Math.atan2(cam.x, cam.z);
    if (kind === 'overview' && this.g.s.settings.cinematic) { this.overviewAngle = az; this.nextShot = null; this.shot = { type: 'overview' }; this.shotUntil = now + 2500; return; }
    let pos;
    const od = this.overviewDist();
    if (kind === 'overview') pos = new THREE.Vector3(Math.sin(az) * od, od * 0.95, Math.cos(az) * od);
    else if (kind === 'top') pos = new THREE.Vector3(0.01, od * 1.5, 0.6);
    else {
      const a = az + (kind === 'left' ? -PI / 2 : PI / 2);
      pos = new THREE.Vector3(Math.sin(a) * od, od * 0.8, Math.cos(a) * od);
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
    // Vollbild-3D: Plätze liegen über dem Bild, also nur den freien Bereich in der Mitte füllen
    const top = document.getElementById('seat2');
    const bot = document.getElementById('seat0');
    const full = top && bot && getComputedStyle(this.container.parentElement).position === 'absolute';
    const freeH = full ? bot.getBoundingClientRect().top - top.getBoundingClientRect().bottom : h;
    this.frameK = Math.max(1, Math.min(1.8, h / Math.max(200, freeH)));
    this.camera.aspect = w / h;
    this.camera.fov = w < h ? 50 : 40;
    this.camera.updateProjectionMatrix();
  }

  setVisible(v) {
    this.visible = v;
    if (v) {
      this.resize();
      this.sync(true);
      this.seats.forEach((st, i) => { if (this.g.P[i].bankrupt) st.falling = true; });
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
      let sub = '';
      let owner = -1;
      if (pr) {
        owner = pr.owner;
        sub = owner >= 0 ? (pr.mortgaged ? 'BELIEHEN' : `Miete ${short(g.rentOf(i))} €`) : `${short(g.buyPrice(i, 0))} €`;
      } else if (f.type === 'festival') sub = `Topf ${short(s.pot)} €`;
      else if (f.type === 'start') sub = `+${short(g.salary(0))} €`;
      else if (f.type === 'tax') sub = f.taxKind === 'income' ? `${short(BAL.incomeTaxFixed * g.mult)} € / 10 %` : `${short(BAL.wealthTax * g.mult)} €`;
      else if (f.type === 'jail') sub = 'nur zu Besuch';
      const key = `${sub}|${owner}|${pr ? pr.level : ''}`;
      if (force || key !== t.key) {
        t.key = key;
        this.drawLabel(i, sub, owner, pr ? pr.level : 0);
      }
      if (pr) {
        const bkey = `${owner}:${pr.level}:${pr.mortgaged}:${s.level}`;
        if (bkey !== t.bkey) {
          t.bkey = bkey;
          t.holder.clear();
          if (owner >= 0) {
            const color = pr.mortgaged ? '#8a8f99' : g.P[owner].color;
            const m = pr.level > 0 ? propertyModel(pr.level, color, s.level) : flagModel(color);
            if (pr.mortgaged) m.rotation.z = 0.5;
            t.holder.add(m);
            t.grow = force ? 1 : 0;
          }
        }
      }
    });
    // Topf
    const potKey = short(s.pot);
    if (potKey !== this.potKey) {
      this.potKey = potKey;
      const rel = s.pot / g.mult;
      const n = s.pot > 0 ? Math.min(60, Math.round(Math.log10(1 + rel / 10) * 18)) : 0;
      this.potCoins.clear();
      // Münzstapel spiralförmig verteilen
      for (let k = 0; k < n; k++) {
        const stack = k % 7;
        const layer = Math.floor(k / 7);
        const a = stack * 0.9;
        const r = stack === 0 ? 0 : 0.27;
        const c = mesh(this.coinGeo, M.coin, Math.cos(a) * r, 0.018 + layer * 0.037, Math.sin(a) * r);
        c.rotation.y = k;
        this.potCoins.add(c);
      }
      const sp = textSprite(`Topf ${short(s.pot)} €`, '#ffd27a', 48);
      this.potLabel.material.map.dispose();
      this.potLabel.material.map = sp.material.map;
      this.potLabel.material.needsUpdate = true;
    }
    // Geldstapel, Besitzkarten und Namensschilder der Spieler
    this.seats.forEach((st, i) => {
      const p = g.P[i];
      const n = p.bankrupt || p.cash <= 0 ? 0 : Math.max(1, Math.min(16, Math.round(Math.log10(1 + p.cash / g.mult) * 4 - 6)));
      if (String(n) !== st.stackKey) {
        st.stackKey = String(n);
        st.stack.clear();
        for (let k = 0; k < n; k++) {
          const pile = k % 2;
          const b = mesh(G.note, [M.noteSide, M.noteSide, k > 9 ? M.noteBig : M.note, M.noteSide, M.noteSide, M.noteSide], pile * 0.05 - 0.02, 0.008 + Math.floor(k / 2) * 0.016, pile * 0.3 - 0.15);
          b.rotation.y = PI / 2 + ((k * 0.37) % 0.3) - 0.15;
          st.stack.add(b);
        }
        const coins = Math.min(6, Math.ceil(n / 3));
        for (let k = 0; k < coins; k++) st.stack.add(mesh(G.coin, M.coin, 0.42, 0.018 + k * 0.036, 0.05));
      }
      this.layoutDeeds(st, i);
      const bkey = `${p.short}|${p.bankrupt}|${short(p.cash)}`;
      if (bkey !== st.badgeKey) {
        st.badgeKey = bkey;
        drawBadge(st.bc, p, short(p.cash));
        st.badge.material.map.needsUpdate = true;
      }
    });
  }

  // Besitzkarten nach Vierteln gefächert vor den Spieler legen
  layoutDeeds(st, pi) {
    const s = this.g.s;
    const owned = this.g.ownedBy(pi);
    const key = owned.map((fi) => `${fi}:${s.props[fi].level}:${s.props[fi].mortgaged ? 1 : 0}`).join(',');
    if (key === st.deedKey) return;
    st.deedKey = key;
    st.deeds.clear();
    if (!owned.length) return;
    const groups = [...new Set(owned.map((fi) => FIELDS[fi].group))].sort((a, b) => GROUP_FIELDS[a][0] - GROUP_FIELDS[b][0]);
    const CW = 0.44;
    const FAN = 0.2;
    const GAP = 0.16;
    const widths = groups.map((grp) => CW + (GROUP_FIELDS[grp].filter((fi) => s.props[fi].owner === pi).length - 1) * FAN);
    const total = widths.reduce((a, w) => a + w, 0) + GAP * (groups.length - 1);
    const sc = Math.min(1, 7.6 / total);
    st.deeds.scale.setScalar(sc);
    let x = total / 2;
    groups.forEach((grp, gi) => {
      const mine = GROUP_FIELDS[grp].filter((fi) => s.props[fi].owner === pi);
      const full = grp !== 'hub' && grp !== 'util' && mine.length === GROUP_FIELDS[grp].length;
      mine.forEach((fi, k) => {
        const pr = s.props[fi];
        const card = new THREE.Group();
        card.position.set(x - CW / 2 - k * FAN, k * 0.013, (k % 2) * 0.03);
        card.rotation.y = PI + (k - (mine.length - 1) / 2) * 0.06;
        const m = mesh(G.deed, deedMaterials(fi));
        m.castShadow = false;
        m.userData.fi = fi;
        if (pr.mortgaged) m.rotation.z = PI;
        card.add(m);
        // Häuser/Hotel als Marker auf der Karte
        if (!pr.mortgaged && pr.level > 0) {
          if (pr.level >= 5) card.add(mesh(G.deedHotel, ownerMat('#d63d3a'), 0, 0.04, 0.2));
          else for (let h = 0; h < pr.level; h++) card.add(mesh(G.deedHouse, ownerMat('#1fa463'), (h - (pr.level - 1) / 2) * 0.085, 0.032, 0.2));
        }
        if (full && k === mine.length - 1) {
          const ring = mesh(new THREE.BoxGeometry(CW + (mine.length - 1) * FAN + 0.08, 0.004, 0.68), ownerMat('#f5b642', true));
          ring.position.set((mine.length - 1) * FAN / 2, -0.006, 0);
          ring.castShadow = false;
          card.add(ring);
        }
        st.deeds.add(card);
      });
      x -= widths[gi] + GAP;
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
    const grd = g.createLinearGradient(0, 0, W, H);
    grd.addColorStop(0, corner ? '#fbf5e6' : '#fbf8f1');
    grd.addColorStop(1, corner ? '#f1e6cc' : '#f1eadb');
    g.fillStyle = grd;
    g.fillRect(0, 0, W, H);
    if (f.type === 'street') {
      g.fillStyle = GROUPS[f.group].color;
      g.fillRect(0, 0, W, H * 0.23);
    }
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    let y = f.type === 'street' ? H * 0.42 : H * 0.36;
    if (f.icon) {
      g.font = `${corner ? 120 : 84}px ${FONT}`;
      g.fillText(f.icon, W / 2, corner ? H * 0.32 : H * 0.3);
      y = corner ? H * 0.62 : H * 0.55;
    }
    g.fillStyle = '#1b2230';
    g.font = `800 ${corner ? 42 : 34}px ${FONT}`;
    const lines = wrapText(g, f.name.toUpperCase(), W - 28).slice(0, 2);
    lines.forEach((l, k) => g.fillText(l, W / 2, y + k * 40 - (lines.length - 1) * 20));
    if (sub) {
      g.font = `${owner >= 0 ? 800 : 600} ${corner ? 32 : 30}px ${FONT}`;
      g.fillStyle = sub === 'BELIEHEN' ? '#b42318' : owner >= 0 ? '#0f7a4f' : '#5d6676';
      g.fillText(sub, W / 2, H * (corner ? 0.84 : 0.79));
    }
    if (owner >= 0) {
      const p = this.g.P[owner];
      g.fillStyle = p.color;
      g.fillRect(0, H - 20, W, 20);
      if (level > 0) {
        g.font = `700 24px ${FONT}`;
        g.fillStyle = '#1b2230';
        g.fillText(level >= 5 ? buildingName(5, this.g.s.level) : `${level} ${level === 1 ? 'Haus' : 'Häuser'}`, W / 2, H * 0.9);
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
    }
  }

  // Sitzende Charaktere animieren
  updateSeats(dt) {
    const g = this.g;
    const now = performance.now();
    const k = 1 - Math.exp(-dt * 10);
    this.seats.forEach((st, i) => {
      const p = g.P[i];
      const ud = st.fig.userData;
      const tt = this.time + i * 1.3;
      if (st.moodUntil && now > st.moodUntil) { st.mood = 'idle'; st.moodUntil = 0; }
      const active = g.s.turn === i && g.s.phase !== 'over';
      let armL = 0.12;
      let armR = -0.12;
      let reachL = -0.75;
      let reachR = -0.75;
      let lean = Math.sin(tt * 1.6) * 0.02;
      let jump = 0;
      let headTilt = 0;
      let headTurn = Math.sin(tt * 0.5) * 0.15;
      if (p.bankrupt) {
        if (st.falling) st.fall = Math.min(1, st.fall + dt * 1.6);
        headTilt = 0.5;
        armL = 0.1; armR = -0.1;
        reachL = reachR = -1.2;
        headTurn = 0;
      } else {
        st.fall = 0;
        st.falling = false;
        if (st.mood === 'happy' || st.mood === 'win') {
          jump = Math.abs(Math.sin(tt * (st.mood === 'win' ? 7 : 9))) * 0.3;
          armL = 2.6 + Math.sin(tt * 12) * 0.3;
          armR = -2.6 - Math.sin(tt * 12) * 0.3;
          reachL = reachR = 0;
          headTilt = -0.15;
        } else if (st.mood === 'sad') {
          headTilt = 0.45;
          lean = 0.2;
          armL = 0.05; armR = -0.05;
          reachL = reachR = -0.3;
        } else if (active) {
          lean = 0.1 + Math.sin(tt * 3) * 0.03;
          armR = -1.9 - Math.sin(tt * 6) * 0.45; // winken
          reachR = -0.2;
          headTurn = 0;
        }
      }
      // blinzeln
      st.blink -= dt;
      const closed = st.blink < 0.12;
      if (st.blink < 0) st.blink = 2.5 + Math.random() * 3.5;
      ud.eyes.forEach((e) => { e.scale.y = closed ? 0.15 : 1; });
      ud.body.position.y = jump;
      ud.body.rotation.x = lean;
      ud.head.rotation.x = THREE.MathUtils.lerp(ud.head.rotation.x, headTilt, k);
      ud.head.rotation.y = THREE.MathUtils.lerp(ud.head.rotation.y, headTurn, k * 0.5);
      ud.armL.rotation.z = THREE.MathUtils.lerp(ud.armL.rotation.z, -armL, k);
      ud.armR.rotation.z = THREE.MathUtils.lerp(ud.armR.rotation.z, -armR, k);
      ud.armL.rotation.x = THREE.MathUtils.lerp(ud.armL.rotation.x, reachL, k);
      ud.armR.rotation.x = THREE.MathUtils.lerp(ud.armR.rotation.x, reachR, k);
      // nach vorn auf den Tisch sinken bei Bankrott
      st.fig.rotation.x = ease(st.fall) * 0.7;
      st.fig.rotation.z = ease(st.fall) * 0.2;
      st.fig.position.y = SEAT_Y + 0.02 - ease(st.fall) * 0.1;
      if (this.tokens[i]) {
        this.tokens[i].grp.visible = !p.bankrupt;
        this.tokens[i].plate.visible = !p.bankrupt;
      }
    });
  }

  // fliegende Geldscheine und schwebende Beträge
  updateMoney(dt) {
    this.flying = this.flying.filter((f) => {
      f.t += dt;
      const u = clamp01(f.t / f.dur);
      if (f.t < 0) { f.m.visible = false; return true; }
      f.m.visible = true;
      const e = ease(u);
      f.m.position.lerpVectors(f.from, f.to, e);
      f.m.position.y += Math.sin(u * PI) * f.h;
      f.m.rotation.set(Math.sin(u * PI * 3) * 0.6, f.spin * u, Math.cos(u * PI * 2) * 0.4);
      if (u >= 1) { this.scene.remove(f.m); return false; }
      return true;
    });
    this.floats = this.floats.filter((f) => {
      f.t += dt;
      f.sp.position.y = f.y0 + f.t * 0.8;
      f.sp.material.opacity = 1 - clamp01((f.t - 0.9) / 0.6);
      if (f.t > 1.5) { this.scene.remove(f.sp); f.sp.material.map.dispose(); return false; }
      return true;
    });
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
      this.shot = !s.settings.cinematic ? { type: 'free' } : s.phase === 'over' ? { type: 'overview', sweep: false } : { type: 'follow', pi: s.turn };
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
      const od = this.overviewDist();
      pos = new THREE.Vector3(Math.sin(a) * od, od * 0.95, Math.cos(a) * od);
      target = new THREE.Vector3(0, -0.3, 0);
      k = 1.2;
    } else if (sh.type === 'follow') {
      const tk = this.tokens[sh.pi ?? s.turn];
      const tp = tk.grp.position;
      const human = this.g.P[sh.pi ?? s.turn].human;
      const dir = new THREE.Vector3(tp.x, 0, tp.z);
      if (dir.lengthSq() < 0.01) dir.set(0, 0, 1);
      dir.normalize();
      target = new THREE.Vector3(tp.x * 0.55, 0, tp.z * 0.55);
      const fk = 1 + ((this.frameK || 1) - 1) * 0.6;
      const dist = (human ? 7 : 10) * fk;
      const hgt = (human ? 6.5 : 9) * fk;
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
      pos = bp.clone().addScaledVector(o, 3.6).add(side).setY(6.8);
      target = bp.clone().setY(0.6);
      k = 2.6;
    } else if (sh.type === 'seat') {
      const sp = seatPos(sh.pi);
      const inward = sp.clone().multiplyScalar(-1).normalize();
      const side = new THREE.Vector3(-inward.z, 0, inward.x).multiplyScalar(1.2);
      const fk = 1 + ((this.frameK || 1) - 1) * 0.7;
      pos = sp.clone().addScaledVector(inward, 6.6 * fk).add(side).setY(4.4 * fk);
      target = sp.clone().addScaledVector(inward, 1.1).setY(0.35);
      k = 2.4;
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
    this.updateSeats(dt);
    this.updateMoney(dt);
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
