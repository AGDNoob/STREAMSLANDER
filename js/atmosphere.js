import * as THREE from 'three';
import { fx } from './fx.js';
import { clamp, rand } from './util.js';

// =====================================================================
//  Wetter & Hintergrund pro Abschnitt
//  · Black Blizzard: schwarzer Schneesturm, Bergkette ringsum. Wutphase → Berge
//    werden grau und schießen Laser. Nach dem Sieg faden die Berge ins Schwarze.
//  · Titan Complex: bunt eskalierendes Gewitter mit Wolkendecke, Blitze im 16tel-Takt.
//  · SITE: Screenshots am Himmel + alles zusammen: Schneesturm & Berge ab Kampfstart,
//    Gewitter, ab Phase 2 Laser-Modus, Phase 3 alles auf Anschlag.
// =====================================================================
const BASE_SKY = new THREE.Color(0x07030d);
const STORM_SKY = new THREE.Color(0x3b4150);
const THUNDER_SKY = new THREE.Color(0x120822);
const BOLT_COLORS = [0xff2e63, 0xff4fd8, 0x4af0ff, 0x3d7bff, 0xffd400, 0xff3b1f, 0xb04dff, 0x5dff6a, 0xff8a00];
const WHITE = new THREE.Color(0xffffff);
const tmpC = new THREE.Color();
const tmpV = new THREE.Vector3();

// weich: 1 innerhalb von a, 0 ab b
const near = (d, a, b) => clamp((b - d) / (b - a), 0, 1);
const approach = (v, target, rate, dt) => v + (target - v) * (1 - Math.exp(-rate * dt));
const pick = arr => arr[Math.floor(Math.random() * arr.length)];

function dotTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.45, 'rgba(255,255,255,0.9)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

function cloudTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  for (let i = 0; i < 220; i++) {
    const x = Math.random() * 512, y = Math.random() * 512, r = rand(30, 110);
    const v = Math.floor(rand(120, 255));
    // kachelbar: auch versetzt an den Rändern zeichnen
    for (const ox of [-512, 0, 512]) for (const oy of [-512, 0, 512]) {
      const grd = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
      grd.addColorStop(0, `rgba(${v},${v},${v},0.22)`);
      grd.addColorStop(1, `rgba(${v},${v},${v},0)`);
      g.fillStyle = grd;
      g.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export class Atmosphere {
  constructor(scene, rooms, stars) {
    this.scene = scene;
    this.stars = stars;
    this.t = 0;
    this.lastBeat = null;
    this.lastSub = null;
    this.dot = dotTexture();
    this.cloudTex = cloudTexture();
    this.flashLight = new THREE.HemisphereLight(0xc9b8ff, 0x2a0a40, 0);
    scene.add(this.flashLight);
    this.bolt = 0;                                  // Helligkeit des letzten Blitzes (0..1)
    this.boltColor = new THREE.Color(0xb04dff);     // Farbe des letzten Blitzes

    const ctr = r => new THREE.Vector3((r.x0 + r.x1) / 2, r.y, (r.z0 + r.z1) / 2);
    this.blizzCenter = ctr(rooms.arena1);
    this.titanCenter = ctr(rooms.arena2);
    this.siteCenter = ctr(rooms.boss);

    this.blizz = { storm: 0, gray: 0, black: 0, vis: 0, laser: 0 };
    this.titan = { rain: 0, clouds: 0, nextAmbient: 1, wasDone: false };
    this.site = { vis: 0, storm: 0, rain: 0, clouds: 0, mount: 0, gray: 0, black: 0, laser: 0, nextAmbient: 1, wasDead: false };

    this.ranges = {
      blizz: this.buildRange(this.blizzCenter, 34),
      site: this.buildRange(this.siteCenter, 30),
    };
    this.snow = this.buildSnow();
    this.rain = this.buildRain();
    this.bolts = [];
    this.clouds = {
      titan: this.buildClouds(this.titanCenter),
      site: this.buildClouds(this.siteCenter, 105), // über den Screenshots
    };
    this.buildScreenshots();
  }

  // ------------------------------------------------------------ Bergkette (+ Laser)
  buildRange(c, n) {
    const group = new THREE.Group();
    group.visible = false;
    this.scene.add(group);
    const lineMat = new THREE.LineBasicMaterial({ color: 0x9fe8ff, transparent: true, fog: false, opacity: 0 });
    const meshes = [], peaks = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rand(-0.06, 0.06);
      const dist = rand(200, 300);
      const h = rand(90, 230) * (i % 3 === 0 ? 1.25 : 1);
      const r = rand(55, 95);
      const geo = new THREE.ConeGeometry(r, h, 9, 7);
      const pos = geo.attributes.position;
      for (let k = 0; k < pos.count; k++) {
        const y = pos.getY(k);
        if (y < h / 2 - 0.1) {
          const f = 1 - (y + h / 2) / h;
          pos.setX(k, pos.getX(k) * (0.6 + Math.random() * 0.8));
          pos.setZ(k, pos.getZ(k) * (0.6 + Math.random() * 0.8));
          pos.setY(k, y + rand(-14, 14) * f);
        }
      }
      geo.computeVertexNormals();
      const flat = geo.toNonIndexed();
      const p = flat.attributes.position;
      const base = [], gray = [];
      for (let k = 0; k < p.count; k++) {
        const t = clamp((p.getY(k) + h / 2) / h, 0, 1);
        const rock = new THREE.Color(0x040508).lerp(new THREE.Color(0x141a28), t);
        const col = t > 0.8 ? new THREE.Color(0x6d7f9c).lerp(new THREE.Color(0x2c3548), Math.random() * 0.6) : rock;
        base.push(col.r, col.g, col.b);
        const gcol = new THREE.Color(0x4a4a4e).lerp(new THREE.Color(0xa8a8ae), t);
        gray.push(gcol.r, gcol.g, gcol.b);
      }
      flat.setAttribute('color', new THREE.Float32BufferAttribute(base.slice(), 3));
      const mesh = new THREE.Mesh(flat, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, transparent: true, opacity: 0 }));
      mesh.position.set(c.x + Math.cos(a) * dist, c.y - 25 + h / 2, c.z + Math.sin(a) * dist);
      mesh.rotation.y = rand(0, Math.PI);
      mesh.userData = { base, gray };
      mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 25), lineMat));
      group.add(mesh);
      meshes.push(mesh);
      peaks.push({ pos: new THREE.Vector3(mesh.position.x, c.y - 25 + h, mesh.position.z), h });
    }

    // Laser aus den höchsten Gipfeln
    const lgeo = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true);
    lgeo.rotateX(Math.PI / 2);
    lgeo.translate(0, 0, 0.5);
    const add = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false };
    const lasers = [...peaks].sort((x, y) => y.h - x.h).slice(0, 12).map((pk, i) => {
      const color = i % 3 === 2 ? 0x9fe8ff : 0xff2e63;
      const core = new THREE.Mesh(lgeo, new THREE.MeshBasicMaterial({ color: 0xffffff, ...add }));
      const glow = new THREE.Mesh(lgeo, new THREE.MeshBasicMaterial({ color, ...add }));
      const g = new THREE.Group();
      g.add(core, glow);
      g.position.copy(pk.pos);
      g.visible = false;
      this.scene.add(g);
      const tip = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.dot, color, ...add }));
      tip.position.copy(pk.pos);
      tip.visible = false;
      this.scene.add(tip);
      return { g, core, glow, tip, from: new THREE.Vector3(), to: new THREE.Vector3(), aim: new THREE.Vector3(), k: 1, on: 0, phase: i };
    });
    return { c, group, meshes, lineMat, lasers, state: { gray: -1, black: -1 } };
  }

  // vis: sichtbar 0..1, gray: Wutphase, black: besiegt, laser: Laser an
  updateRange(R, dt, vis, gray, black, laser, newBeat) {
    const s = R.state;
    if (Math.abs(s.gray - gray) > 0.004 || Math.abs(s.black - black) > 0.004) {
      s.gray = gray; s.black = black;
      const keep = 1 - black;
      for (const m of R.meshes) {
        const { base, gray: g } = m.userData;
        const arr = m.geometry.attributes.color.array;
        for (let k = 0; k < arr.length; k++) arr[k] = (base[k] + (g[k] - base[k]) * gray) * keep;
        m.geometry.attributes.color.needsUpdate = true;
      }
      tmpC.set(0x9fe8ff).lerp(new THREE.Color(0xff2e63), gray).multiplyScalar(keep);
      R.lineMat.color.copy(tmpC);
    }
    R.group.visible = vis > 0.01;
    for (const m of R.meshes) m.material.opacity = vis;
    R.lineMat.opacity = vis;

    const on = laser > 0.02 && vis > 0.05;
    for (const l of R.lasers) {
      l.g.visible = on;
      l.tip.visible = on;
      if (!on) { l.aim.set(0, 0, 0); continue; }
      if (newBeat != null && (newBeat + l.phase) % 4 === 0) this.retarget(R, l, Math.random() < 0.45);
      if (l.k === 1 && l.aim.lengthSq() === 0) this.retarget(R, l, false);
      l.k = Math.min(1, l.k + dt * 2.2);
      l.aim.lerpVectors(l.from, l.to, l.k * l.k * (3 - 2 * l.k));
      l.g.lookAt(l.aim);
      const len = l.g.position.distanceTo(l.aim) * 1.6;
      if (newBeat != null) l.on = 1;
      l.on = Math.max(0.55, l.on - dt * 2.5);
      const w = (2.2 + l.on * 2.5) * laser;
      l.core.scale.set(w * 0.35, w * 0.35, len);
      l.glow.scale.set(w, w, len);
      l.core.material.opacity = 0.9 * laser * vis;
      l.glow.material.opacity = 0.55 * l.on * laser * vis;
      l.tip.material.opacity = laser * vis;
      l.tip.scale.setScalar(25 + l.on * 25);
    }
  }

  retarget(R, l, overArena) {
    l.from.copy(l.aim.lengthSq() ? l.aim : R.c);
    const c = R.c;
    if (overArena) l.to.set(c.x + rand(-40, 40), c.y + rand(35, 70), c.z + rand(-40, 40));
    else l.to.set(c.x + rand(-250, 250), c.y + rand(120, 320), c.z + rand(-250, 250));
    l.k = 0;
  }

  // ------------------------------------------------------------ Schnee (schwarz)
  buildSnow() {
    const n = 4200, S = 70;
    const off = new Float32Array(n * 3), pos = new Float32Array(n * 3), col = new Float32Array(n * 3), spd = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      off[i * 3] = rand(-S / 2, S / 2); off[i * 3 + 1] = rand(-S / 4, S / 4); off[i * 3 + 2] = rand(-S / 2, S / 2);
      const r = Math.random();
      const v = r < 0.82 ? rand(0, 0.05) : r < 0.95 ? rand(0.15, 0.3) : 0.95; // fast alles schwarz, ein paar helle
      col[i * 3] = v; col[i * 3 + 1] = v; col[i * 3 + 2] = v * 1.05;
      spd[i] = rand(0.7, 1.3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = new THREE.PointsMaterial({ size: 0.55, map: this.dot, vertexColors: true, transparent: true, depthWrite: false, opacity: 0 });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    pts.visible = false;
    this.scene.add(pts);
    return { pts, off, spd, n, S };
  }

  updateSnow(dt, cam, storm, density = 1) {
    const s = this.snow;
    s.pts.visible = storm > 0.01;
    if (!s.pts.visible) return;
    s.pts.material.opacity = clamp(storm, 0, 1);
    s.pts.geometry.setDrawRange(0, Math.floor(s.n * density));
    const S = s.S, H = S / 2;
    const wind = 10 + storm * 22;
    const swirl = storm > 1.2 ? (storm - 1.2) * 30 : 0;
    const pos = s.pts.geometry.attributes.position.array;
    const t = this.t;
    for (let i = 0; i < s.n; i++) {
      const k = i * 3, sp = s.spd[i];
      s.off[k] += (wind + Math.sin(t * 0.7 + i) * 4) * sp * dt + Math.sin(t * 2 + i * 0.3) * swirl * dt;
      s.off[k + 1] -= (5 + storm * 4) * sp * dt;
      s.off[k + 2] += (Math.sin(t * 0.5 + i * 0.1) * 6 + Math.cos(t * 2.3 + i) * swirl) * sp * dt;
      pos[k] = cam.position.x + ((s.off[k] - cam.position.x) % S + S) % S - H;
      pos[k + 1] = cam.position.y + ((s.off[k + 1] - cam.position.y) % (S / 2) + S / 2) % (S / 2) - S / 4;
      pos[k + 2] = cam.position.z + ((s.off[k + 2] - cam.position.z) % S + S) % S - H;
    }
    s.pts.geometry.attributes.position.needsUpdate = true;
  }

  // ------------------------------------------------------------ Regen
  buildRain() {
    const n = 2200, S = 60;
    const off = new Float32Array(n * 3), pos = new Float32Array(n * 6), spd = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      off[i * 3] = rand(-S / 2, S / 2); off[i * 3 + 1] = rand(-S / 3, S / 3); off[i * 3 + 2] = rand(-S / 2, S / 2);
      spd[i] = rand(0.8, 1.25);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.LineBasicMaterial({ color: 0xaab4ff, transparent: true, opacity: 0, depthWrite: false });
    const lines = new THREE.LineSegments(geo, mat);
    lines.frustumCulled = false;
    lines.visible = false;
    this.scene.add(lines);
    return { lines, off, spd, n, S };
  }

  updateRain(dt, cam, rain) {
    const r = this.rain;
    r.lines.visible = rain > 0.01;
    if (!r.lines.visible) return;
    r.lines.material.opacity = clamp(rain, 0, 1) * 0.45;
    // Regen leuchtet kurz in der Blitzfarbe auf
    r.lines.material.color.set(0xaab4ff).lerp(this.boltColor, clamp(this.bolt, 0, 1) * 0.8);
    const S = r.S, H = S / 2, V = S / 1.5;
    const fall = 38 + rain * 20, slant = 6 + rain * 6;
    const pos = r.lines.geometry.attributes.position.array;
    for (let i = 0; i < r.n; i++) {
      const k = i * 3, sp = r.spd[i];
      r.off[k] += slant * sp * dt;
      r.off[k + 1] -= fall * sp * dt;
      const j = i * 6;
      pos[j] = cam.position.x + ((r.off[k] - cam.position.x) % S + S) % S - H;
      pos[j + 1] = cam.position.y + ((r.off[k + 1] - cam.position.y) % V + V) % V - V / 2;
      pos[j + 2] = cam.position.z + ((r.off[k + 2] - cam.position.z) % S + S) % S - H;
      pos[j + 3] = pos[j] - slant * 0.03; pos[j + 4] = pos[j + 1] + 1.3; pos[j + 5] = pos[j + 2];
    }
    r.lines.geometry.attributes.position.needsUpdate = true;
  }

  // ------------------------------------------------------------ Wolkendecke (leuchtet in Blitzfarbe)
  buildClouds(c, height = 70) {
    const layers = [];
    for (let i = 0; i < 2; i++) {
      const tex = this.cloudTex.clone();
      tex.needsUpdate = true;
      tex.repeat.set(3 + i, 3 + i);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.MeshBasicMaterial({
        map: tex, color: 0x2a2140, transparent: true, opacity: 0, depthWrite: false, fog: false, side: THREE.DoubleSide,
      }));
      m.rotation.x = Math.PI / 2;
      m.position.set(c.x, c.y + height + i * 14, c.z);
      m.visible = false;
      this.scene.add(m);
      layers.push({ m, tex, speed: i ? -0.004 : 0.006 });
    }
    return layers;
  }

  updateClouds(layers, dt, amount) {
    for (const L of layers) {
      L.m.visible = amount > 0.01;
      if (!L.m.visible) continue;
      L.tex.offset.x += L.speed * dt * (1 + amount * 3);
      L.tex.offset.y += L.speed * 0.6 * dt * (1 + amount * 3);
      L.m.material.opacity = amount;
      L.m.material.color.set(0x1c1530).lerp(this.boltColor, clamp(this.bolt, 0, 1) * 0.35);
    }
  }

  // ------------------------------------------------------------ Blitze
  // sky: Blitz zwischen den Wolken (schlägt nicht ein)
  strike(center, cam, { rMin = 22, rMax = 85, big = false, sky = false, color = pick(BOLT_COLORS) } = {}) {
    const a = rand(0, Math.PI * 2), r = rand(rMin, rMax);
    let from, to;
    if (sky) {
      from = new THREE.Vector3(center.x + Math.cos(a) * r, center.y + rand(55, 75), center.z + Math.sin(a) * r);
      const b = a + rand(-1.2, 1.2), r2 = rand(10, 120);
      to = new THREE.Vector3(center.x + Math.cos(b) * r2, center.y + rand(50, 72), center.z + Math.sin(b) * r2);
    } else {
      to = new THREE.Vector3(center.x + Math.cos(a) * r, center.y, center.z + Math.sin(a) * r);
      from = to.clone().add(new THREE.Vector3(rand(-25, 25), rand(70, 90), rand(-25, 25)));
    }
    const mid = from.clone().lerp(to, 0.5);
    const toCam = tmpV.subVectors(cam.position, mid).normalize();
    const dir = to.clone().sub(from).normalize();
    const side = new THREE.Vector3().crossVectors(dir, toCam).normalize();
    const strands = [];
    const ribbon = (pts, w) => strands.push({ pts, w });
    // Band aus allen Ästen, f = Breitenfaktor (Kern schmal, Glühen breit)
    const build = f => {
      const verts = [];
      for (const { pts, w: sw } of strands) {
        const w2 = sw * f;
        for (let i = 0; i < pts.length - 1; i++) {
          const p = pts[i], q = pts[i + 1];
          const a1 = p.clone().addScaledVector(side, -w2), a2 = p.clone().addScaledVector(side, w2);
          const b1 = q.clone().addScaledVector(side, -w2), b2 = q.clone().addScaledVector(side, w2);
          verts.push(a1.x, a1.y, a1.z, a2.x, a2.y, a2.z, b1.x, b1.y, b1.z, a2.x, a2.y, a2.z, b2.x, b2.y, b2.z, b1.x, b1.y, b1.z);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
      return geo;
    };
    const path = (p0, p1, segs, jag) => {
      const pts = [];
      for (let i = 0; i <= segs; i++) {
        const p = p0.clone().lerp(p1, i / segs);
        if (i > 0 && i < segs) { p.x += rand(-jag, jag); p.y += rand(-jag, jag) * (sky ? 0.6 : 0.2); p.z += rand(-jag, jag); }
        pts.push(p);
      }
      return pts;
    };
    const main = path(from, to, 16, big ? 9 : 6);
    const w = big ? 1.6 : sky ? 0.9 : 1.1;
    ribbon(main, w);
    for (let b = 0; b < (big ? 6 : sky ? 4 : 3); b++) {
      const s = main[2 + Math.floor(Math.random() * 12)];
      const end = s.clone().add(new THREE.Vector3(rand(-30, 30), sky ? rand(-12, 8) : rand(-45, -15), rand(-30, 30)));
      ribbon(path(s, end, 6, 4), w * 0.45);
    }
    const col = new THREE.Color(color);
    const add = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false };
    const core = new THREE.Mesh(build(0.45), new THREE.MeshBasicMaterial({ color: col.clone().lerp(WHITE, 0.55), side: THREE.DoubleSide, ...add }));
    core.add(new THREE.Mesh(build(2.2), new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide, ...add })));
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.dot, color: col, ...add }));
    if (sky) glow.position.copy(mid); else glow.position.copy(to).setY(to.y + 2);
    glow.scale.setScalar(sky ? 60 : big ? 32 : 20);
    // Wolken leuchten oben dort auf, wo der Blitz herkommt
    const cloud = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.dot, color: col, ...add }));
    cloud.position.copy(from);
    cloud.scale.setScalar(big ? 90 : 55);
    this.scene.add(core, glow, cloud);
    const life = big ? 0.45 : 0.3;
    this.bolts.push({ core, sprites: [glow, cloud], life, max: life });
    this.bolt = Math.max(this.bolt, big ? 0.9 : sky ? 0.2 : 0.4);
    this.boltColor.copy(col);
  }

  // level 1 = Wetterleuchten, 2 = Kampf, 3 = komplett ausgerastet.
  // Ohne Takt (vor dem Kampf) zufällig, im Kampf auf 16tel, Beats und Takte.
  thunder(center, cam, level, newBeat, newSub, timer, dt) {
    if (newSub == null && newBeat == null) {
      timer.nextAmbient -= dt;
      if (timer.nextAmbient <= 0) {
        timer.nextAmbient = rand(0.3, 1.2) / level;
        this.strike(center, cam, { rMin: 50, rMax: 150, sky: Math.random() < 0.5, big: Math.random() < 0.2 });
      }
      return;
    }
    const xl = level >= 3;
    if (newSub != null) {
      // 16tel: Blitze zwischen den Wolken
      const n = xl ? 2 : Math.random() < 0.7 ? 1 : 0;
      for (let i = 0; i < n; i++) this.strike(center, cam, { sky: true, rMin: 0, rMax: 90 });
    }
    if (newBeat == null) return;
    // Beat: Einschläge, jeder 4. eine Salve, jeder 16. alles
    const n = newBeat % 16 === 0 ? (xl ? 14 : 10) : newBeat % 4 === 0 ? (xl ? 7 : 5) : (xl ? 3 : 2);
    for (let i = 0; i < n; i++) this.strike(center, cam, { big: newBeat % 4 === 0 && i < 2 });
    const hex = '#' + this.boltColor.getHexString();
    if (newBeat % 16 === 0) { fx.flash(hex, 0.2, 260); fx.shake(0.35); }
    else if (newBeat % 4 === 0) { fx.flash(hex, 0.1, 180); fx.shake(0.15); }
  }

  updateBolts(dt) {
    for (const b of this.bolts) {
      b.life -= dt;
      const k = Math.max(0, b.life / b.max);
      const flicker = Math.sin(b.life * 90) > -0.3 ? 1 : 0.25;
      b.core.material.opacity = k * flicker;
      b.core.children[0].material.opacity = k * flicker * 0.75;
      b.sprites[0].material.opacity = k * 0.8;
      b.sprites[1].material.opacity = k * 0.35;
      if (b.life <= 0) {
        this.scene.remove(b.core, ...b.sprites);
        for (const m of [b.core, b.core.children[0]]) { m.geometry.dispose(); m.material.dispose(); }
        for (const s of b.sprites) s.material.dispose();
      }
    }
    this.bolts = this.bolts.filter(b => b.life > 0);
  }

  // ------------------------------------------------------------ SITE-Screenshots
  buildScreenshots() {
    const loader = new THREE.TextureLoader();
    const texs = ['assets/img/site_bg1.webp', 'assets/img/site_bg2.webp'].map(src => {
      const t = loader.load(src, tex => {
        for (const s of this.shots) if (s.tex === tex) s.fit();
      });
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    });
    this.shotGroup = new THREE.Group();
    this.shotGroup.position.copy(this.siteCenter);
    this.scene.add(this.shotGroup);
    this.shots = [];
    const used = [];
    const frameColors = [0xff2e63, 0xff00ff, 0xffd400];
    for (let i = 0; i < 16; i++) {
      // zufällige Richtung, nicht zu nah an einem anderen Bild
      let a, e, tries = 0;
      do {
        a = rand(0, Math.PI * 2);
        e = rand(0.15, 0.45);
        tries++;
      } while (tries < 40 && used.some(u => Math.abs(Math.atan2(Math.sin(u.a - a), Math.cos(u.a - a))) < 0.3 && Math.abs(u.e - e) < 0.25));
      used.push({ a, e });
      const dist = rand(130, 190); // vor den Bergen
      const tex = texs[i % 2];
      const w = rand(38, 70);
      const pic = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, fog: false, transparent: true, opacity: 0 }));
      const frame = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: frameColors[i % 3], fog: false, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
      frame.position.z = -0.5;
      const g = new THREE.Group();
      g.add(frame, pic);
      g.position.set(Math.cos(a) * Math.cos(e) * dist, Math.sin(e) * dist + 10, Math.sin(a) * Math.cos(e) * dist);
      g.lookAt(0, 15, 0);
      g.rotateZ(rand(-0.25, 0.25));
      this.shotGroup.add(g);
      const shot = {
        g, pic, frame, tex, w, pop: 0, bob: rand(0, 6),
        fit() {
          const asp = tex.image ? tex.image.width / tex.image.height : 2.3;
          pic.scale.set(w, w / asp, 1);
          frame.scale.set(w + 3, w / asp + 3, 1);
        },
      };
      shot.fit();
      this.shots.push(shot);
    }
  }

  updateShots(dt, boss, newBeat) {
    const S = this.site;
    this.shotGroup.visible = S.vis > 0.01;
    if (!this.shotGroup.visible) return;
    const phase = boss.state === 'fight' || boss.state === 'intro' ? boss.phase || 1 : 0;
    const spin = boss.state === 'dead' ? 0.02 : phase >= 3 ? 0.12 : phase === 2 ? 0.05 : 0;
    this.shotGroup.rotation.y += spin * dt;
    if (newBeat != null) {
      pick(this.shots).pop = newBeat % 4 === 0 ? 1 : 0.6;
      if (newBeat % 4 === 0) for (const o of this.shots) o.pop = Math.max(o.pop, 0.35);
    }
    for (const s of this.shots) {
      s.pop = Math.max(0, s.pop - dt * 2.5);
      s.g.scale.setScalar(1 + s.pop * 0.18);
      s.g.position.y += Math.sin(this.t * 0.6 + s.bob) * 0.02;
      s.pic.material.opacity = S.vis * 0.92;
      s.pic.material.color.setScalar(1 + s.pop * 0.8);
      s.frame.material.opacity = S.vis * (0.35 + s.pop * 0.65);
    }
  }

  // ------------------------------------------------------------ Update
  // g: { cam, pos, fight, arenas, boss, music }
  update(dt, g) {
    this.t += dt;
    const { cam, pos, music, boss } = g;
    const [a1, a2] = g.arenas;
    const fightName = music.current ? music.current.name : null;
    const bf = g.fight ? music.beatF() : null;
    const beat = bf == null ? null : Math.floor(bf);
    const sub = bf == null ? null : Math.floor(bf * 4);
    const newBeat = beat != null && beat !== this.lastBeat ? beat : null;
    const newSub = sub != null && sub !== this.lastSub ? sub : null;
    this.lastBeat = beat;
    this.lastSub = sub;

    // ---------- Black Blizzard
    const B = this.blizz;
    const dB = Math.hypot(pos.x - this.blizzCenter.x, pos.z - this.blizzCenter.z);
    const inBlizzFight = g.fight && g.fight.type === 'mini' && g.fight.arena === a1;
    const raging = inBlizzFight && a1.enemy && a1.enemy.raging;
    B.vis = approach(B.vis, near(dB, 40, 95), 2, dt);
    B.storm = approach(B.storm, a1.done ? 0 : (raging ? 1.5 : inBlizzFight ? 1.1 : 0.6) * near(dB, 30, 85), a1.done ? 0.5 : 1.5, dt);
    B.gray = approach(B.gray, raging ? 1 : 0, 1.6, dt);
    B.black = approach(B.black, a1.done ? 1 : 0, 0.45, dt);
    B.laser = approach(B.laser, raging ? 1 : 0, 3, dt);
    this.updateRange(this.ranges.blizz, dt, B.vis, B.gray, B.black, B.laser, inBlizzFight && fightName === 'blizzFight' ? newBeat : null);

    // ---------- Titan Complex: Gewitter
    const T = this.titan;
    const dT = Math.hypot(pos.x - this.titanCenter.x, pos.z - this.titanCenter.z);
    const inTitanFight = g.fight && g.fight.type === 'mini' && g.fight.arena === a2;
    const titanXL = inTitanFight && a2.enemy && a2.enemy.raging;
    const titanZone = near(dT, 35, 110);
    T.rain = approach(T.rain, a2.done ? 0 : (titanXL ? 1.4 : inTitanFight ? 1.15 : 0.6) * titanZone, a2.done ? 0.4 : 1.5, dt);
    T.clouds = approach(T.clouds, a2.done ? 0 : (inTitanFight ? 0.95 : 0.6) * titanZone, a2.done ? 0.4 : 1.5, dt);
    if (a2.done && !T.wasDone) { // letzte, fette Salve beim Sieg
      for (let i = 0; i < 8; i++) this.strike(this.titanCenter, cam, { rMin: 20, rMax: 70, big: i < 4 });
      fx.flash('#ff4fd8', 0.3, 500);
    }
    T.wasDone = a2.done;
    if (!a2.done && titanZone > 0.05) {
      if (inTitanFight && fightName === 'titanFight') this.thunder(this.titanCenter, cam, titanXL ? 3 : 2, newBeat, newSub, T, dt);
      else if (!inTitanFight) this.thunder(this.titanCenter, cam, 1, null, null, T, dt);
    }

    // ---------- SITE: Screenshots + Schneesturm + Berge + Gewitter
    const S = this.site;
    const dS = Math.hypot(pos.x - this.siteCenter.x, pos.z - this.siteCenter.z);
    const siteFight = g.fight && g.fight.type === 'boss' && (boss.state === 'fight' || boss.state === 'intro');
    const siteDead = boss.state === 'dying' || boss.state === 'dead';
    const phase = siteFight ? boss.phase || 1 : 0;
    const siteZone = near(dS, 60, 120);
    S.vis = approach(S.vis, pos.z < -285 ? near(dS, 150, 230) * 0.6 + 0.4 * clamp((-285 - pos.z) / 30, 0, 1) : 0, 1.2, dt);
    S.storm = approach(S.storm, [0, 0.7, 1.0, 1.4][phase] * siteZone, siteDead ? 0.5 : 1.5, dt);
    S.rain = approach(S.rain, [0, 0.5, 1.1, 1.4][phase] * siteZone, siteDead ? 0.4 : 1.5, dt);
    S.clouds = approach(S.clouds, [0, 0.5, 0.85, 1][phase] * siteZone, siteDead ? 0.4 : 1.5, dt);
    S.mount = approach(S.mount, (siteFight || siteDead) ? siteZone : 0, 1.2, dt);
    S.gray = approach(S.gray, phase >= 2 ? 1 : 0, 1.6, dt);
    S.black = approach(S.black, siteDead ? 1 : 0, 0.45, dt);
    S.laser = approach(S.laser, phase >= 2 ? 1 : 0, 3, dt);
    const siteBeat = fightName === 'boss' ? newBeat : null;
    this.updateRange(this.ranges.site, dt, S.mount, S.gray, S.black, S.laser, siteBeat);
    if (siteFight && fightName === 'boss') {
      // Phase 1: Einschläge im Takt. Ab Phase 2 (Laser-Modus) komplett ausgerastet.
      if (phase === 1) {
        if (newBeat != null) this.strike(this.siteCenter, cam, { rMin: 35, rMax: 110, big: newBeat % 4 === 0 });
        if (newSub != null && Math.random() < 0.3) this.strike(this.siteCenter, cam, { sky: true, rMin: 0, rMax: 90 });
      } else {
        this.thunder(this.siteCenter, cam, phase >= 3 ? 3 : 2, siteBeat, newSub, S, dt);
      }
    }
    if (boss.state === 'dead' && !S.wasDead) {
      for (let i = 0; i < 10; i++) this.strike(this.siteCenter, cam, { rMin: 30, rMax: 90, big: i < 4 });
    }
    S.wasDead = boss.state === 'dead';
    this.updateShots(dt, boss, siteBeat);

    // ---------- gemeinsam: Schnee, Regen, Wolken, Blitze
    const blizzStorm = clamp(B.storm, 0, 1) * B.vis;
    const siteStorm = clamp(S.storm, 0, 1);
    this.updateSnow(dt, cam, Math.max(B.storm * Math.min(1, B.vis * 2), S.storm), S.storm > B.storm ? 0.7 : 1);
    this.updateRain(dt, cam, Math.max(T.rain, S.rain));
    this.updateClouds(this.clouds.titan, dt, T.clouds);
    this.updateClouds(this.clouds.site, dt, S.clouds);
    this.updateBolts(dt);
    this.bolt = approach(this.bolt, 0, 14, dt);
    const thunderZone = Math.max(a2.done ? 0 : titanZone, S.clouds);
    this.flashLight.color.copy(this.boltColor);
    this.flashLight.intensity = this.bolt * 2.2 * Math.max(thunderZone, 0.15);

    // ---------- Himmel & Nebel
    tmpC.copy(BASE_SKY).lerp(STORM_SKY, Math.max(blizzStorm, siteStorm * 0.6) * 0.85);
    tmpC.lerp(THUNDER_SKY, clamp((a2.done ? 0.4 : 1) * titanZone + S.clouds * 0.5, 0, 1));
    tmpC.lerp(this.boltColor, clamp(this.bolt * thunderZone, 0, 1) * 0.22);
    this.scene.background.copy(tmpC);
    this.scene.fog.color.copy(tmpC);
    // im Bosskampf weniger Nebel, damit man die Attacken noch sieht
    const fogStorm = Math.max(blizzStorm, siteStorm * 0.35);
    this.scene.fog.near = 40 - fogStorm * 28;
    this.scene.fog.far = 170 - fogStorm * 80;
    if (this.stars) this.stars.material.opacity = 1 - Math.max(blizzStorm, siteStorm * 0.7, T.clouds, S.clouds) * 0.95;
  }
}
