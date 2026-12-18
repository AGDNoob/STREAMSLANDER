import * as THREE from 'three';
import { textTexture } from './util.js';
import { World } from './physics.js';
import { makeChair, makeCan, makeDoor, makeLog } from './props.js';

// =====================================================================
//  Grundriss. x = Osten, z = Süden (Norden = -z), y = Höhe.
//
//  START → Gang A (Dimension Intro) → Gang B (Pre-Drop, Treppe hoch)
//        → ARENA 1: Black Blizzard
//        → Gang C (God Complex Intro 1, Treppe runter) → Gang D (Intro 2)
//        → ARENA 2: Titan Complex
//        → Gang E (Accelerate Loop 1) → Gang F (Loop 2, Treppe) → Gang G (Loop 3, Treppe)
//        → letzter Raum
//
//  Jeder Gang ist ein Pfad aus Eckpunkten [x, z, y]. Die Musik wird über die
//  ganze Länge des Gangs von vol[0] auf vol[1] lauter.
//  Räume: doors = Türöffnungen pro Seite (n/s/w/e), blocks = Deckung [x, z, breite x, breite z, höhe]
// =====================================================================
const HALF_PI = Math.PI / 2;
const PI = Math.PI;

const ROOM_LIST = {
  start: {
    x0: -8, x1: 8, z0: -8, z1: 8, y: 0, h: 1.2, collideH: 5,
    music: 'blizzA', vol: 0.1, doors: { n: [[-3, 3]] },
  },
  ...corridor('a', [[0, -8, 0], [0, -60, 0], [40, -60, 0], [40, -110, 0]], { music: 'blizzA', vol: [0.1, 0.3] }),
  ...corridor('b', [[40, -110, 0], [40, -140, 3], [75, -140, 3]], { music: 'blizzB', vol: [0.07, 0.24] }),
  arena1: {
    x0: 75, x1: 111, z0: -158, z1: -122, y: 3, h: 7, arena: true, light: 0x2a6cff,
    music: 'blizzB', vol: 0.25, fightMusic: 'blizzFight', doneMusic: 'titanIntro1', doneVol: 0.1,
    doors: { w: [[-143, -137]], n: [[90, 96]] },
    entry: { x: 78.5, z: -140, yaw: -HALF_PI },
    drop: [93, -140, 1], // Waffe liegt oben auf der Plattform
    blocks: [
      [84, -131, 2.5, 2.5, 6], [102, -131, 2.5, 2.5, 6], [84, -149, 2.5, 2.5, 6], [102, -149, 2.5, 2.5, 6],
      [93, -140, 8, 8, 1],
    ],
  },
  ...corridor('c', [[93, -158, 3], [93, -195, -2], [60, -195, -2], [60, -225, -2]], { music: 'titanIntro1', vol: [0.1, 0.3] }),
  ...corridor('d', [[60, -225, -2], [60, -260, -2], [26, -260, -2]], { music: 'titanIntro2', vol: [0.28, 0.45] }),
  arena2: {
    x0: -10, x1: 26, z0: -278, z1: -242, y: -2, h: 7, arena: true, light: 0x9b2aff,
    music: 'titanIntro2', vol: 0.45, fightMusic: 'titanFight', doneMusic: 'loop1', doneVol: 0.1,
    doors: { e: [[-263, -257]], n: [[5, 11]] },
    entry: { x: 23.5, z: -260, yaw: HALF_PI },
    drop: [8, -254, 0],
    blocks: [
      [8, -250, 10, 1, 1.4], [8, -270, 10, 1, 1.4], [-4, -260, 1, 10, 1.4], [20, -260, 1, 10, 1.4],
      [8, -260, 3, 3, 6],
    ],
  },
  ...corridor('e', [[8, -278, -2], [8, -320, -2], [-30, -320, -2], [-30, -350, -2]], { music: 'loop1', vol: [0.1, 0.25] }),
  ...corridor('f', [[-30, -350, -2], [-30, -385, 1], [10, -385, 1]], { music: 'loop2', vol: [0.25, 0.4] }),
  ...corridor('g', [[10, -385, 1], [40, -385, 1], [40, -425, 4]], { music: 'loop3', vol: [0.4, 0.55] }),
  boss: {
    x0: 10, x1: 70, z0: -485, z1: -425, y: 4, h: 9, arena: true, light: 0xff2e63,
    music: 'loop3', vol: 0.55, doors: { s: [[37, 43]] },
    entry: { x: 40, z: -428, yaw: 0 },
    blocks: [
      [28, -467, 3, 3, 7], [52, -467, 3, 3, 7], [28, -443, 3, 3, 7], [52, -443, 3, 3, 7],
      [20, -455, 6, 6, 1], [60, -455, 6, 6, 1], [40, -477, 6, 6, 1],
    ],
  },
};
export const ROOMS = ROOM_LIST;

// =====================================================================
//  Deko & Running Gags. rot: Blickrichtung (0 = nach Süden/+z, π/2 = nach Osten).
//  An der Westwand hängt man mit rot π/2, Ostwand −π/2, Nordwand 0, Südwand π.
//  dy = Höhe über dem Boden an der Stelle.
// =====================================================================
const CHAIR_LINES = [
  'NEIN. — Acer-Stuhl',
  'Acer-Stuhl hat sich gemeldet.',
  'Der Stuhl macht besseren Content als du.',
  'Acer-Stuhl beantragt Zeugenschutz.',
  'Acer-Stuhl wurde zum GOAT erklärt.',
];

const DECO = [
  // --- Start
  { type: 'sign', text: 'Willkommen in STREAMSLANDER', x: -7.7, z: 0, rot: HALF_PI, dy: 2.2 },
  { type: 'chair', x: 5, z: -4, rot: -0.56 },
  { type: 'sign', text: ['ACER-STUHL', 'Hauptzeuge'], x: 7.7, z: -4, rot: -HALF_PI, dy: 2.2 },
  // --- Gang A
  { type: 'poster', name: 'how-to-plattformer-1', x: 2.7, z: -22, rot: -HALF_PI, w: 3.2, dy: 2.2 },
  { type: 'sign', text: ['ACHTUNG WILDSCHWEIN', 'letzte Sichtung: A3 Richtung Köln'], x: -2.7, z: -34, rot: HALF_PI, dy: 2.3 },
  { type: 'poster', name: 'wildschwein', x: -2.7, z: -47, rot: HALF_PI, w: 3.2, dy: 2.2 },
  { type: 'poster', name: 'arctic-lights', x: 24, z: -62.7, rot: 0, w: 4, dy: 2.3 },
  { type: 'sign', text: ['Kuckuck hat diesen Gang', 'präventiv verlassen'], x: 14, z: -57.3, rot: PI, dy: 2.3 },
  { type: 'poster', name: 'lambo-vault-2', x: 42.7, z: -78, rot: -HALF_PI, w: 4, dy: 2.3 },
  { type: 'sign', text: ['LAMBO-VAULT', '1 neues Fahrzeug · Quelle: unklar'], x: 42.7, z: -87, rot: -HALF_PI, dy: 2.3 },
  { type: 'cans', x: 37.7, z: -100, n: 3 },
  { type: 'sign', text: ['MONSTER-WHITE-VORRAT', '3 Dosen · kritischer Stand'], x: 37.3, z: -100, rot: HALF_PI, dy: 2.2 },
  // --- Gang B (Treppe hoch)
  { type: 'poster', name: 'battle-48h', x: 37.3, z: -125, rot: HALF_PI, w: 3.5, dy: 2.2 },
  { type: 'chair', x: 60, z: -141.9, rot: 0 },
  { type: 'sign', text: ['ACER-STUHL', '(schon wieder)'], x: 60, z: -142.7, rot: 0, dy: 2.6 },
  // --- Arena 1
  { type: 'poster', name: 'baumrettung', x: 110.7, z: -140, rot: -HALF_PI, w: 8, dy: 3.6 },
  { type: 'poster', name: 'kartell-boss', x: 102, z: -157.7, rot: 0, w: 7, dy: 3.4 },
  { type: 'poster', name: 'demon-grind', x: 93, z: -122.3, rot: PI, w: 7, dy: 3.4 },
  // --- Gang C (Treppe runter)
  { type: 'sign', text: ['VERMISST: STEVE', 'zuletzt gesehen mit 732 Demons', 'Hinweise an: Kurzhaarmeister'], x: 95.7, z: -172, rot: -HALF_PI, dy: 2.2 },
  { type: 'poster', name: 'baby-lolli', x: 90.3, z: -186, rot: HALF_PI, w: 3, dy: 2.2 },
  { type: 'door', label: ['MARBLES', 'gleich.'], x: 80, z: -197.75, rot: 0 },
  { type: 'poster', name: 'skibidi-toilet', x: 62.7, z: -212, rot: -HALF_PI, w: 3.2, dy: 2.2 },
  // --- Gang D
  { type: 'log', x: 62.2, z: -236, rot: 0 },
  { type: 'sign', text: ['TUNG TUNG TUNG SAHUR', 'er kommt mit dem Holz'], x: 62.7, z: -236, rot: -HALF_PI, dy: 2.5 },
  { type: 'poster', name: 'triple-t-bald', x: 62.7, z: -229, rot: -HALF_PI, w: 3, dy: 2.2 },
  { type: 'chair', x: 58, z: -250, rot: HALF_PI },
  { type: 'sign', text: ['ACER-STUHL', 'beantragt Zeugenschutz'], x: 57.3, z: -250, rot: HALF_PI, dy: 2.6 },
  { type: 'poster', name: 'sonnen-kuckuck', x: 42, z: -262.7, rot: 0, w: 4, dy: 2.3 },
  // --- Arena 2
  { type: 'poster', name: 'haarvorfall', x: -9.7, z: -260, rot: HALF_PI, w: 8, dy: 3.6 },
  { type: 'poster', name: 'how-to-plattformer-2', x: 0, z: -277.7, rot: 0, w: 6, dy: 3.4 },
  { type: 'poster', name: 'lambo-vault-1', x: 8, z: -242.3, rot: PI, w: 7, dy: 3.4 },
  // --- Gang E
  { type: 'sign', text: ['UPDATE: Kurzhaarmeister', 'erhöht auf 733 Demons.', 'Steve: weiterhin vermisst.'], x: 5.3, z: -300, rot: HALF_PI, dy: 2.2 },
  { type: 'poster', name: 'battle-48h', x: -12, z: -322.7, rot: 0, w: 4, dy: 2.3 },
  { type: 'sign', text: ['WILDSCHWEIN-SICHTUNG:', 'hier. gerade eben.'], x: -27.3, z: -338, rot: -HALF_PI, dy: 2.3 },
  // --- Gang F (Treppe)
  { type: 'poster', name: 'wildschwein', x: -32.7, z: -368, rot: HALF_PI, w: 3.2, dy: 2.2 },
  { type: 'sign', text: ['ELE SPONGEBOB-ZONE', 'Behörden-Hintergrundmusik'], x: -8, z: -387.7, rot: 0, dy: 2.4 },
  // --- Gang G (Treppe)
  { type: 'poster', name: 'demon-grind', x: 25, z: -387.7, rot: 0, w: 4, dy: 2.3 },
  { type: 'sign', text: ['Ab hier kein', 'Respawn-Mitleid.'], x: 42.7, z: -405, rot: -HALF_PI, dy: 2.3 },
  // --- Letzter Raum
  { type: 'chair', x: 13.5, z: -482, rot: PI / 4 },
  { type: 'sign', text: ['ACER-STUHL', 'will nur zuschauen'], x: 15, z: -484.7, rot: 0, dy: 2.6 },
  { type: 'poster', name: 'kartell-boss', x: 10.3, z: -455, rot: HALF_PI, w: 10, dy: 4.6 },
  { type: 'poster', name: 'baumrettung', x: 69.7, z: -455, rot: -HALF_PI, w: 10, dy: 4.6 },
  { type: 'poster', name: 'sonnen-kuckuck', x: 40, z: -484.7, rot: 0, w: 12, dy: 4.6 },
];

// Stellen, an denen beim Vorbeilaufen etwas passiert
const TRIGGERS = [
  { x: 80, z: -195, r: 3.5, say: ['Marbles: gleich.', 'Marbles: später vielleicht.', 'Marbles: gleich gleich.', 'Marbles-Hungersnot: Tag 412.', 'Marbles: ...gleich.'] },
  { x: -8, z: -385, r: 5, say: ['Der Chat hat ELE SPONGEBOB angemacht.', 'Der Chat hat ELE SPONGEBOB SCHON WIEDER angemacht.', 'Chat. Bitte. Nicht schon wieder ELE SPONGEBOB.'], ele: true },
];

// =====================================================================
//  Gang-Generator: macht aus Eckpunkten Räume mit passenden Türen,
//  Treppen (wenn sich y ändert) und Lautstärke-Verlauf.
// =====================================================================
function corridor(name, pts, { w = 6, h = 4.5, music, vol }) {
  const half = w / 2;
  const axisOf = i => (pts[i][0] !== pts[i + 1][0] ? 'x' : 'z');
  const lens = pts.slice(1).map((p, i) => Math.abs(p[0] - pts[i][0]) + Math.abs(p[1] - pts[i][1]));
  const total = lens.reduce((a, b) => a + b, 0);
  const rooms = {};
  let acc = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az, ay] = pts[i];
    const [bx, bz, by] = pts[i + 1];
    const axis = axisOf(i);
    const A = axis === 'x' ? ax : az, B = axis === 'x' ? bx : bz;
    const dir = Math.sign(B - A);
    const turnIn = i > 0 && axisOf(i - 1) !== axis;
    const turnOut = i < pts.length - 2 && axisOf(i + 1) !== axis;
    const a = A + (turnIn ? dir * half : 0);
    const b = B + (turnOut ? dir * half : 0);
    const lo = Math.min(a, b), hi = Math.max(a, b);
    const r = axis === 'x'
      ? { x0: lo, x1: hi, z0: az - half, z1: az + half }
      : { x0: ax - half, x1: ax + half, z0: lo, z1: hi };
    r.y = Math.min(ay, by);
    r.h = h + Math.abs(by - ay);
    r.music = music;
    const v0 = vol[0] + (vol[1] - vol[0]) * (acc / total);
    acc += lens[i];
    const v1 = vol[0] + (vol[1] - vol[0]) * (acc / total);
    r.vol = [v0, v1];
    r.flow = { axis, from: a, to: b };
    if (ay !== by) r.stairs = { axis, from: a + dir * 2, to: B - dir * (turnOut ? half : 0) - dir * 1.5, y0: ay, y1: by };

    // Türen: hinten immer ganz offen, vorne ganz offen oder (bei Kurve) seitlich
    const full = axis === 'x' ? [r.z0, r.z1] : [r.x0, r.x1];
    const back = axis === 'x' ? (dir > 0 ? 'w' : 'e') : (dir > 0 ? 'n' : 's');
    const front = axis === 'x' ? (dir > 0 ? 'e' : 'w') : (dir > 0 ? 's' : 'n');
    r.doors = { [back]: [full] };
    if (turnOut) {
      const [nx, nz] = pts[i + 2];
      const side = axis === 'x' ? (nz < bz ? 'n' : 's') : (nx < bx ? 'w' : 'e');
      r.doors[side] = [[B - half, B + half]];
    } else {
      r.doors[front] = [full];
    }
    rooms[name + i] = r;
  }
  return rooms;
}

// Lautstärke an einer Stelle im Raum (für Gänge mit Verlauf)
export function roomVolume(room, pos) {
  if (!Array.isArray(room.vol)) return room.vol;
  const f = room.flow;
  const c = f.axis === 'x' ? pos.x : pos.z;
  const t = Math.min(1, Math.max(0, (c - f.from) / (f.to - f.from)));
  return room.vol[0] + (room.vol[1] - room.vol[0]) * t;
}

export function centerOf(room) {
  return new THREE.Vector3((room.x0 + room.x1) / 2, room.y, (room.z0 + room.z1) / 2);
}

export function roomAt(x, z) {
  for (const key in ROOMS) {
    const r = ROOMS[key];
    if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) return key;
  }
  return null;
}

export function buildLevel(scene) {
  scene.background = new THREE.Color(0x07030d);
  scene.fog = new THREE.Fog(0x07030d, 40, 170);
  scene.add(new THREE.HemisphereLight(0x8a6cff, 0x200a18, 1.1));
  const sun = new THREE.DirectionalLight(0xffffff, 0.7);
  sun.position.set(30, 50, 20);
  scene.add(sun);

  const world = new World();
  const mats = {
    wall: new THREE.MeshStandardMaterial({ color: 0x1c1030, roughness: 0.9 }),
    block: new THREE.MeshStandardMaterial({ color: 0x2b1a45, roughness: 0.8 }),
    step: new THREE.MeshStandardMaterial({ color: 0x24143a, roughness: 0.9 }),
    edge: new THREE.LineBasicMaterial({ color: 0xff2e63 }),
    edgeBlock: new THREE.LineBasicMaterial({ color: 0x4af0ff }),
  };
  const gridImg = makeGridCanvas();

  const solid = (x0, y0, z0, x1, y1, z1, mat, edge, visible = true) => {
    world.addBox(x0, y0, z0, x1, y1, z1);
    if (!visible) return;
    const geo = new THREE.BoxGeometry(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0));
    const m = new THREE.Mesh(geo, mat);
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    if (edge) m.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), edge));
    scene.add(m);
  };

  const gates = {};

  for (const key in ROOMS) {
    const r = ROOMS[key];
    const w = r.x1 - r.x0, d = r.z1 - r.z0;

    // Boden (sichtbar) + Boden-Box (Kollision)
    const tex = new THREE.CanvasTexture(gridImg);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(w / 4, d / 4);
    tex.colorSpace = THREE.SRGBColorSpace;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ map: tex, roughness: 1 }));
    floor.rotation.x = -HALF_PI;
    floor.position.set((r.x0 + r.x1) / 2, r.y, (r.z0 + r.z1) / 2);
    scene.add(floor);
    world.addBox(r.x0, r.y - 1, r.z0, r.x1, r.y, r.z1);

    // Wände mit Türöffnungen
    const T = 0.25;
    const top = r.y + r.h;
    const ctop = r.y + Math.max(r.h, r.collideH || 0);
    const sides = {
      n: { lo: r.x0, hi: r.x1, fixed: r.z0, along: 'x' },
      s: { lo: r.x0, hi: r.x1, fixed: r.z1, along: 'x' },
      w: { lo: r.z0, hi: r.z1, fixed: r.x0, along: 'z' },
      e: { lo: r.z0, hi: r.z1, fixed: r.x1, along: 'z' },
    };
    for (const [side, sd] of Object.entries(sides)) {
      const holes = (r.doors && r.doors[side]) || [];
      for (const [a, b] of complement(sd.lo, sd.hi, holes)) {
        const box = sd.along === 'x'
          ? [a, r.y, sd.fixed - T, b, top, sd.fixed + T]
          : [sd.fixed - T, r.y, a, sd.fixed + T, top, b];
        solid(...box, mats.wall, mats.edge);
        if (ctop > top) {
          // unsichtbare Verlängerung (z. B. Geländer am Start)
          const c = box.slice();
          c[1] = top; c[4] = ctop;
          world.addBox(...c);
        }
      }
      // Laser-Tore in Arena-Türen
      if (r.arena) {
        for (const [a, b] of holes) {
          const box = sd.along === 'x'
            ? [a, r.y, sd.fixed - T, b, r.y + 6, sd.fixed + T]
            : [sd.fixed - T, r.y, a, sd.fixed + T, r.y + 6, b];
          const col = world.addBox(...box);
          col.active = false;
          const plane = new THREE.Mesh(
            new THREE.BoxGeometry(box[3] - box[0], box[4] - box[1], box[5] - box[2]),
            new THREE.MeshBasicMaterial({ color: 0xff2e63, transparent: true, opacity: 0.35, depthWrite: false }),
          );
          plane.position.set((box[0] + box[3]) / 2, (box[1] + box[4]) / 2, (box[2] + box[5]) / 2);
          plane.visible = false;
          scene.add(plane);
          (gates[key] ||= []).push({ col, plane });
        }
      }
    }

    // Treppen
    if (r.stairs) buildStairs(r, (...b) => solid(...b, mats.step, mats.edge));

    // Deckung
    for (const [cx, cz, sx, sz, h] of r.blocks || []) {
      solid(cx - sx / 2, r.y, cz - sz / 2, cx + sx / 2, r.y + h, cz + sz / 2, mats.block, mats.edgeBlock);
    }

    if (r.light) {
      const l = new THREE.PointLight(r.light, 80, 70, 1.4);
      l.position.set((r.x0 + r.x1) / 2, r.y + r.h + 3, (r.z0 + r.z1) / 2);
      scene.add(l);
    }
  }

  // Bodenhöhe an einer Stelle (für Deko auf Treppen)
  const down = new THREE.Vector3(0, -1, 0);
  const floorAt = (x, z) => 80 - world.raycast(new THREE.Vector3(x, 80, z), down, 200);

  // Deko & Gags
  const loader = new THREE.TextureLoader();
  const frameMat = new THREE.MeshBasicMaterial({ color: 0xff2e63 });
  const props = [];
  for (const it of DECO) {
    const rot = it.rot || 0;
    // ein Stück vor der Wand messen, damit der Strahl nicht die Wand trifft
    const fy = floorAt(it.x + Math.sin(rot) * 0.8, it.z + Math.cos(rot) * 0.8);
    const g = new THREE.Group();
    g.position.set(it.x, fy + (it.dy || 0), it.z);
    g.rotation.y = rot;
    scene.add(g);

    if (it.type === 'sign') {
      const lines = Array.isArray(it.text) ? it.text : [it.text];
      const hgt = 0.55 + lines.length * 0.42;
      const tex = textTexture(lines, { w: 768, h: Math.round(768 * hgt / 4.6), bg: '#8b5a2b', border: '#3a240f', font: 'bold 50px "Trebuchet MS", sans-serif' });
      g.add(new THREE.Mesh(new THREE.PlaneGeometry(4.6, hgt), new THREE.MeshBasicMaterial({ map: tex })));
    } else if (it.type === 'poster') {
      const frame = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), frameMat);
      frame.position.z = -0.02;
      const pic = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0x222222 }));
      g.add(frame, pic);
      const setSize = aspect => {
        const h = it.w / aspect;
        pic.scale.set(it.w, h, 1);
        frame.scale.set(it.w + 0.3, h + 0.3, 1);
      };
      setSize(16 / 9);
      loader.load(`assets/img/posters/${it.name}.jpg`, tex => {
        tex.colorSpace = THREE.SRGBColorSpace;
        pic.material = new THREE.MeshBasicMaterial({ map: tex });
        setSize(tex.image.width / tex.image.height);
      });
    } else if (it.type === 'chair') {
      const chair = makeChair();
      g.add(chair);
      const center = new THREE.Vector3(it.x, fy + 1, it.z);
      const prop = {
        spinV: 0,
        target: {
          center, radius: 0.8,
          hit: () => {
            if (prop.spinV < 4) prop.say = true;
            prop.spinV = 14;
            return true;
          },
        },
        update(dt, hud) {
          if (prop.say) { prop.say = false; hud.message(CHAIR_LINES[props.chairLine++ % CHAIR_LINES.length], 1800); }
          chair.userData.spin.rotation.y += prop.spinV * dt;
          prop.spinV *= Math.exp(-dt * 1.5);
        },
      };
      props.push(prop);
    } else if (it.type === 'cans') {
      for (let k = 0; k < it.n; k++) {
        const can = makeCan(1);
        can.position.set(0, 0, (k - (it.n - 1) / 2) * 0.6);
        g.add(can);
      }
    } else if (it.type === 'door') {
      g.add(makeDoor(it.label));
    } else if (it.type === 'log') {
      g.add(makeLog());
    }
  }
  props.chairLine = 0;

  // Sterne (weit weg, ohne Nebel)
  const starPos = [];
  for (let i = 0; i < 1400; i++) {
    const v = new THREE.Vector3().randomDirection();
    v.y = Math.abs(v.y) * 0.8 + 0.05;
    v.multiplyScalar(700);
    starPos.push(v.x + 20, v.y, v.z - 240);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, fog: false, transparent: true }));
  scene.add(stars);

  return {
    world,
    stars,
    props,
    triggers: TRIGGERS.map(t => ({ ...t, i: 0, inside: false })),
    lock(key) { for (const g of gates[key] || []) { g.col.active = true; g.plane.visible = true; } },
    unlock(key) { for (const g of gates[key] || []) { g.col.active = false; g.plane.visible = false; } },
  };
}

// Treppe aus Stufen à 0,5 Einheiten Höhe
function buildStairs(r, add) {
  const { axis, from, to, y0, y1 } = r.stairs;
  const n = Math.round(Math.abs(y1 - y0) / 0.5);
  const len = (to - from) / n;
  const base = r.y;
  const slab = (a, b, h) => {
    if (h <= base + 1e-3 || Math.abs(b - a) < 1e-3) return;
    const lo = Math.min(a, b), hi = Math.max(a, b);
    if (axis === 'x') add(lo, base, r.z0, hi, h, r.z1);
    else add(r.x0, base, lo, r.x1, h, hi);
  };
  const minE = axis === 'x' ? r.x0 : r.z0, maxE = axis === 'x' ? r.x1 : r.z1;
  // Podest vor und nach der Treppe
  if (to > from) { slab(minE, from, y0); slab(to, maxE, y1); }
  else { slab(from, maxE, y0); slab(minE, to, y1); }
  for (let i = 0; i < n; i++) slab(from + i * len, from + (i + 1) * len, y0 + ((y1 - y0) * (i + 1)) / n);
}

function complement(lo, hi, holes) {
  const segs = [];
  let cur = lo;
  for (const [a, b] of [...holes].sort((p, q) => p[0] - q[0])) {
    if (a > cur) segs.push([cur, a]);
    cur = Math.max(cur, b);
  }
  if (cur < hi) segs.push([cur, hi]);
  return segs;
}

function makeGridCanvas() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#140a22';
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = '#3d1a5e';
  g.lineWidth = 4;
  g.strokeRect(0, 0, 128, 128);
  return c;
}
