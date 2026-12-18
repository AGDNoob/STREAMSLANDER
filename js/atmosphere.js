import * as THREE from 'three';
import { fx } from './fx.js';
import { clamp, rand } from './util.js';

// =====================================================================
//  Wetter & Hintergrund pro Abschnitt
//  · Black Blizzard: schwarzer Schneesturm, Bergkette ringsum. Wutphase → Berge
//    werden grau und schießen Laser. Nach dem Sieg faden die Berge ins Schwarze.
//  · Titan Complex: Gewitter. Im Kampf schlagen Blitze im Takt des Drops ein.
//  · SITE: Screenshots hängen zufällig verteilt am Himmel.
// =====================================================================
const BASE_SKY = new THREE.Color(0x07030d);
const STORM_SKY = new THREE.Color(0x3b4150);
const THUNDER_SKY = new THREE.Color(0x120822);
const BOLT_SKY = new THREE.Color(0x6b4fa8);
const tmpC = new THREE.Color();
const tmpV = new THREE.Vector3();

// weich: 1 innerhalb von a, 0 ab b
const near = (d, a, b) => clamp((b - d) / (b - a), 0, 1);
const approach = (v, target, rate, dt) => v + (target - v) * (1 - Math.exp(-rate * dt));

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

export class Atmosphere {
  constructor(scene, rooms, stars) {
    this.scene = scene;
    this.rooms = rooms;
    this.stars = stars;
    this.t = 0;
    this.lastBeat = null;
    this.dot = dotTexture();
    this.flashLight = new THREE.HemisphereLight(0xc9b8ff, 0x2a0a40, 0);
    scene.add(this.flashLight);
    this.bolt = 0; // Helligkeit des letzten Blitzes (0..1)

    const c1 = rooms.arena1, c2 = rooms.arena2, c3 = rooms.boss;
    this.blizzCenter = new THREE.Vector3((c1.x0 + c1.x1) / 2, c1.y, (c1.z0 + c1.z1) / 2);
    this.titanCenter = new THREE.Vector3((c2.x0 + c2.x1) / 2, c2.y, (c2.z0 + c2.z1) / 2);
    this.siteCenter = new THREE.Vector3((c3.x0 + c3.x1) / 2, c3.y, (c3.z0 + c3.z1) / 2);

    this.blizz = { storm: 0, gray: 0, black: 0, vis: 0, laser: 0 };
    this.titan = { rain: 0, nextAmbient: 2, wasDone: false };
    this.site = { vis: 0 };

    this.buildMountains();
    this.buildLasers();
    this.snow = this.buildSnow();
    this.rain = this.buildRain();
    this.bolts = [];
    this.buildScreenshots();
  }

  // ------------------------------------------------------------ Berge
  buildMountains() {
    const group = new THREE.Group();
    this.scene.add(group);
    const c = this.blizzCenter;
    this.peaks = [];
    this.mountainMeshes = [];
    const lineMat = new THREE.LineBasicMaterial({ color: 0x9fe8ff, transparent: true, fog: false });
    this.mountainLines = lineMat;
    const n = 34;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rand(-0.06, 0.06);
      const dist = rand(200, 300);
      const h = rand(90, 230) * (i % 3 === 0 ? 1.25 : 1);
      const r = rand(55, 95);
      const geo = new THREE.ConeGeometry(r, h, 9, 7);
      // zerklüften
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
      const geoFlat = geo.toNonIndexed();
      const p = geoFlat.attributes.position;
      const base = [], gray = [];
      for (let k = 0; k < p.count; k++) {
        const t = clamp((p.getY(k) + h / 2) / h, 0, 1);
        // dunkler Fels, oben eisige Kappen
        const rock = new THREE.Color(0x040508).lerp(new THREE.Color(0x141a28), t);
        const col = t > 0.8 ? new THREE.Color(0x6d7f9c).lerp(new THREE.Color(0x2c3548), Math.random() * 0.6) : rock;
        base.push(col.r, col.g, col.b);
        const gcol = new THREE.Color(0x4a4a4e).lerp(new THREE.Color(0xa8a8ae), t);
        gray.push(gcol.r, gcol.g, gcol.b);
      }
      geoFlat.setAttribute('color', new THREE.Float32BufferAttribute(base.slice(), 3));
      const mesh = new THREE.Mesh(geoFlat, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, transparent: true }));
      mesh.position.set(c.x + Math.cos(a) * dist, c.y - 25 + h / 2, c.z + Math.sin(a) * dist);
      mesh.rotation.y = rand(0, Math.PI);
      mesh.userData = { base, gray };
      mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 25), lineMat));
      group.add(mesh);
      this.mountainMeshes.push(mesh);
      this.peaks.push({ pos: new THREE.Vector3(mesh.position.x, c.y - 25 + h, mesh.position.z), h });
    }
    this.mountains = group;
    this.mountainState = { gray: -1, black: -1 };
  }

  recolorMountains(gray, black) {
    const s = this.mountainState;
    if (Math.abs(s.gray - gray) < 0.004 && Math.abs(s.black - black) < 0.004) return;
    s.gray = gray; s.black = black;
    const keep = 1 - black;
    for (const m of this.mountainMeshes) {
      const { base, gray: g } = m.userData;
      const arr = m.geometry.attributes.color.array;
      for (let k = 0; k < arr.length; k++) arr[k] = (base[k] + (g[k] - base[k]) * gray) * keep;
      m.geometry.attributes.color.needsUpdate = true;
    }
    tmpC.set(0x9fe8ff).lerp(new THREE.Color(0xff2e63), gray).multiplyScalar(keep);
    this.mountainLines.color.copy(tmpC);
  }

  // ------------------------------------------------------------ Laser aus den Bergen
  buildLasers() {
    const geo = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true);
    geo.rotateX(Math.PI / 2);
    geo.translate(0, 0, 0.5);
    const sorted = [...this.peaks].sort((a, b) => b.h - a.h).slice(0, 12);
    this.lasers = sorted.map((pk, i) => {
      const color = i % 3 === 2 ? 0x9fe8ff : 0xff2e63;
      const core = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      const glow = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      const g = new THREE.Group();
      g.add(core, glow);
      g.position.copy(pk.pos);
      g.visible = false;
      this.scene.add(g);
      const tip = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.dot, color, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      tip.position.copy(pk.pos);
      tip.scale.setScalar(30);
      tip.visible = false;
      this.scene.add(tip);
      return { g, core, glow, tip, from: new THREE.Vector3(), to: new THREE.Vector3(), aim: new THREE.Vector3(), k: 1, len: 0, on: 0, phase: i };
    });
  }

  retarget(l, overArena) {
    l.from.copy(l.aim.lengthSq() ? l.aim : this.blizzCenter);
    const c = this.blizzCenter;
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

  // ------------------------------------------------------------ Regen
  buildRain() {
    const n = 1700, S = 60;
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

  // ------------------------------------------------------------ Blitze
  strike(center, rMin, rMax, cam, big = false) {
    const a = rand(0, Math.PI * 2), r = rand(rMin, rMax);
    const ground = new THREE.Vector3(center.x + Math.cos(a) * r, center.y, center.z + Math.sin(a) * r);
    const top = ground.clone().add(new THREE.Vector3(rand(-25, 25), rand(90, 140), rand(-25, 25)));
    const toCam = tmpV.subVectors(cam.position, ground).setY(0).normalize();
    const side = new THREE.Vector3(-toCam.z, 0, toCam.x);
    const verts = [];
    const ribbon = (pts, w) => {
      for (let i = 0; i < pts.length - 1; i++) {
        const p = pts[i], q = pts[i + 1];
        const a1 = p.clone().addScaledVector(side, -w), a2 = p.clone().addScaledVector(side, w);
        const b1 = q.clone().addScaledVector(side, -w), b2 = q.clone().addScaledVector(side, w);
        verts.push(a1.x, a1.y, a1.z, a2.x, a2.y, a2.z, b1.x, b1.y, b1.z, a2.x, a2.y, a2.z, b2.x, b2.y, b2.z, b1.x, b1.y, b1.z);
      }
    };
    const path = (from, to, segs, jag) => {
      const pts = [];
      for (let i = 0; i <= segs; i++) {
        const p = from.clone().lerp(to, i / segs);
        if (i > 0 && i < segs) { p.x += rand(-jag, jag); p.z += rand(-jag, jag); p.addScaledVector(side, rand(-jag, jag)); }
        pts.push(p);
      }
      return pts;
    };
    const main = path(top, ground, 16, big ? 9 : 6);
    const w = big ? 1.1 : 0.6;
    ribbon(main, w);
    for (let b = 0; b < (big ? 5 : 3); b++) {
      const s = main[2 + Math.floor(Math.random() * 10)];
      const end = s.clone().add(new THREE.Vector3(rand(-30, 30), rand(-45, -15), rand(-30, 30)));
      ribbon(path(s, end, 6, 4), w * 0.45);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    const core = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    const glowSpr = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.dot, color: 0xb04dff, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    glowSpr.position.copy(ground).setY(ground.y + 2);
    glowSpr.scale.setScalar(big ? 30 : 18);
    this.scene.add(core, glowSpr);
    this.bolts.push({ core, glowSpr, life: big ? 0.45 : 0.3, max: big ? 0.45 : 0.3 });
    this.bolt = Math.max(this.bolt, big ? 1 : 0.6);
    const d = Math.hypot(cam.position.x - ground.x, cam.position.z - ground.z);
    setTimeout(() => fx.sfx(d < 60 ? 'crack' : 'thunder'), Math.min(900, d * 6));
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
        e = rand(0.12, 0.62);
        tries++;
      } while (tries < 40 && used.some(u => Math.abs(Math.atan2(Math.sin(u.a - a), Math.cos(u.a - a))) < 0.3 && Math.abs(u.e - e) < 0.25));
      used.push({ a, e });
      const dist = rand(130, 230);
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

  // ------------------------------------------------------------ Update
  // g: { cam, pos, fight, arenas, boss, music }
  update(dt, g) {
    this.t += dt;
    const { cam, pos, music } = g;
    const [a1, a2] = g.arenas;
    const fightName = music.current ? music.current.name : null;
    const beat = g.fight ? music.beat() : null;
    const newBeat = beat != null && beat !== this.lastBeat ? beat : null;
    this.lastBeat = beat;

    // ---------- Black Blizzard
    const B = this.blizz;
    const dB = Math.hypot(pos.x - this.blizzCenter.x, pos.z - this.blizzCenter.z);
    const inBlizzFight = g.fight && g.fight.type === 'mini' && g.fight.arena === a1;
    const raging = inBlizzFight && a1.enemy && a1.enemy.raging;
    B.vis = approach(B.vis, near(dB, 40, 95), 2, dt);
    const stormTarget = a1.done ? 0 : (raging ? 1.5 : inBlizzFight ? 1.1 : 0.6) * near(dB, 30, 85);
    B.storm = approach(B.storm, stormTarget, a1.done ? 0.5 : 1.5, dt);
    B.gray = approach(B.gray, raging ? 1 : 0, 1.6, dt);
    B.black = approach(B.black, a1.done ? 1 : 0, 0.45, dt);
    B.laser = approach(B.laser, raging ? 1 : 0, 3, dt);
    this.recolorMountains(B.gray, B.black);
    this.mountains.visible = B.vis > 0.01;
    for (const m of this.mountainMeshes) m.material.opacity = B.vis;
    this.mountainLines.opacity = B.vis;
    this.updateSnow(dt, cam, B.storm);
    this.updateLasers(dt, B, inBlizzFight && fightName === 'blizzFight' ? newBeat : null);

    // ---------- Titan Complex
    const T = this.titan;
    const dT = Math.hypot(pos.x - this.titanCenter.x, pos.z - this.titanCenter.z);
    const inTitanFight = g.fight && g.fight.type === 'mini' && g.fight.arena === a2;
    const titanXL = inTitanFight && a2.enemy && a2.enemy.raging;
    const titanZone = near(dT, 35, 110);
    const rainTarget = a2.done ? 0 : (titanXL ? 1.4 : inTitanFight ? 1.1 : 0.55) * titanZone;
    T.rain = approach(T.rain, rainTarget, a2.done ? 0.4 : 1.5, dt);
    this.updateRain(dt, cam, T.rain);
    if (a2.done && !T.wasDone) { // letzter, fetter Blitz beim Sieg
      for (let i = 0; i < 4; i++) this.strike(this.titanCenter, 25, 70, cam, true);
      fx.flash('#d9c8ff', 0.3, 500);
    }
    T.wasDone = a2.done;
    if (inTitanFight && fightName === 'titanFight' && newBeat != null) {
      // Deathstep-Drop: jeder Beat ein Blitz, jeder 4. eine Salve, jeder 16. alles
      const n = newBeat % 16 === 0 ? 6 : newBeat % 4 === 0 ? 3 : 1;
      for (let i = 0; i < n + (titanXL ? 1 : 0); i++) this.strike(this.titanCenter, 22, 85, cam, newBeat % 4 === 0 && i === 0);
      if (newBeat % 16 === 0) { fx.flash('#cdb8ff', 0.22, 260); fx.shake(0.35); }
      else if (newBeat % 4 === 0) { fx.flash('#cdb8ff', titanXL ? 0.16 : 0.12, 200); fx.shake(0.15); }
    } else if (!a2.done && titanZone > 0.05 && !inTitanFight) {
      // Wetterleuchten im Anmarsch
      T.nextAmbient -= dt;
      if (T.nextAmbient <= 0) {
        T.nextAmbient = rand(2.5, 6);
        this.strike(this.titanCenter, 70, 150, cam, Math.random() < 0.3);
      }
    }
    if (titanXL && Math.random() < dt * 3) this.bolt = Math.max(this.bolt, 0.25); // Dauerflackern

    // Blitze ausblenden
    for (const b of this.bolts) {
      b.life -= dt;
      const k = Math.max(0, b.life / b.max);
      const flicker = Math.sin(b.life * 90) > -0.3 ? 1 : 0.25;
      b.core.material.opacity = k * flicker;
      b.glowSpr.material.opacity = k * 0.8;
      if (b.life <= 0) {
        this.scene.remove(b.core, b.glowSpr);
        b.core.geometry.dispose();
        b.core.material.dispose();
        b.glowSpr.material.dispose();
      }
    }
    this.bolts = this.bolts.filter(b => b.life > 0);
    this.bolt = approach(this.bolt, 0, 9, dt);
    this.flashLight.intensity = this.bolt * 4 * Math.max(titanZone, 0.2);

    // ---------- SITE
    const S = this.site;
    const dS = Math.hypot(pos.x - this.siteCenter.x, pos.z - this.siteCenter.z);
    S.vis = approach(S.vis, pos.z < -285 ? near(dS, 150, 230) * 0.6 + 0.4 * clamp((-285 - pos.z) / 30, 0, 1) : 0, 1.2, dt);
    this.updateShots(dt, g, fightName === 'boss' ? newBeat : null);

    // ---------- Himmel & Nebel
    const storm = clamp(B.storm, 0, 1) * B.vis;
    tmpC.copy(BASE_SKY).lerp(STORM_SKY, storm * 0.85);
    tmpC.lerp(THUNDER_SKY, titanZone * (1 - (a2.done ? 0.6 : 0)));
    tmpC.lerp(BOLT_SKY, clamp(this.bolt * titanZone, 0, 1) * 0.7);
    this.scene.background.copy(tmpC);
    this.scene.fog.color.copy(tmpC);
    this.scene.fog.near = 40 - storm * 28;
    this.scene.fog.far = 170 - storm * 80;
    if (this.stars) this.stars.material.opacity = 1 - storm * 0.95;
  }

  updateSnow(dt, cam, storm) {
    const s = this.snow;
    s.pts.visible = storm > 0.01;
    if (!s.pts.visible) return;
    s.pts.material.opacity = clamp(storm, 0, 1);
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
      const x = ((s.off[k] - cam.position.x) % S + S) % S - H;
      const y = ((s.off[k + 1] - cam.position.y) % (S / 2) + S / 2) % (S / 2) - S / 4;
      const z = ((s.off[k + 2] - cam.position.z) % S + S) % S - H;
      pos[k] = cam.position.x + x;
      pos[k + 1] = cam.position.y + y;
      pos[k + 2] = cam.position.z + z;
    }
    s.pts.geometry.attributes.position.needsUpdate = true;
  }

  updateRain(dt, cam, rain) {
    const r = this.rain;
    r.lines.visible = rain > 0.01;
    if (!r.lines.visible) return;
    r.lines.material.opacity = clamp(rain, 0, 1) * 0.45;
    const S = r.S, H = S / 2, V = S / 1.5;
    const fall = 38 + rain * 20, slant = 6 + rain * 6;
    const pos = r.lines.geometry.attributes.position.array;
    for (let i = 0; i < r.n; i++) {
      const k = i * 3, sp = r.spd[i];
      r.off[k] += slant * sp * dt;
      r.off[k + 1] -= fall * sp * dt;
      const x = ((r.off[k] - cam.position.x) % S + S) % S - H;
      const y = ((r.off[k + 1] - cam.position.y) % V + V) % V - V / 2;
      const z = ((r.off[k + 2] - cam.position.z) % S + S) % S - H;
      const j = i * 6;
      pos[j] = cam.position.x + x; pos[j + 1] = cam.position.y + y; pos[j + 2] = cam.position.z + z;
      pos[j + 3] = pos[j] - slant * 0.03; pos[j + 4] = pos[j + 1] + 1.3; pos[j + 5] = pos[j + 2];
    }
    r.lines.geometry.attributes.position.needsUpdate = true;
  }

  updateLasers(dt, B, newBeat) {
    const on = B.laser > 0.02 && B.vis > 0.05;
    for (const l of this.lasers) {
      l.g.visible = on;
      l.tip.visible = on;
      if (!on) { l.aim.set(0, 0, 0); continue; }
      if (newBeat != null && (newBeat + l.phase) % 4 === 0) this.retarget(l, Math.random() < 0.45);
      if (l.k === 1 && l.aim.lengthSq() === 0) this.retarget(l, false);
      l.k = Math.min(1, l.k + dt * 2.2);
      l.aim.lerpVectors(l.from, l.to, l.k * l.k * (3 - 2 * l.k));
      l.g.lookAt(l.aim);
      const len = l.g.position.distanceTo(l.aim) * 1.6;
      if (newBeat != null) l.on = 1;
      l.on = Math.max(0.55, l.on - dt * 2.5);
      const wdt = (2.2 + l.on * 2.5) * B.laser;
      l.core.scale.set(wdt * 0.35, wdt * 0.35, len);
      l.glow.scale.set(wdt, wdt, len);
      l.core.material.opacity = 0.9 * B.laser * B.vis;
      l.glow.material.opacity = 0.55 * l.on * B.laser * B.vis;
      l.tip.material.opacity = B.laser * B.vis;
      l.tip.scale.setScalar(25 + l.on * 25);
    }
  }

  updateShots(dt, g, newBeat) {
    const S = this.site;
    const boss = g.boss;
    this.shotGroup.visible = S.vis > 0.01;
    if (!this.shotGroup.visible) return;
    const phase = boss.state === 'fight' || boss.state === 'intro' ? boss.phase || 1 : 0;
    const spin = boss.state === 'dead' ? 0.02 : phase >= 3 ? 0.12 : phase === 2 ? 0.05 : 0;
    this.shotGroup.rotation.y += spin * dt;
    if (newBeat != null) {
      const s = this.shots[Math.floor(Math.random() * this.shots.length)];
      s.pop = newBeat % 4 === 0 ? 1 : 0.6;
      if (newBeat % 4 === 0) for (const o of this.shots) o.pop = Math.max(o.pop, 0.35);
    }
    for (const s of this.shots) {
      s.pop = Math.max(0, s.pop - dt * 2.5);
      const sc = 1 + s.pop * 0.18;
      s.g.scale.setScalar(sc);
      s.g.position.y += Math.sin(this.t * 0.6 + s.bob) * 0.02;
      s.pic.material.opacity = S.vis * 0.92;
      s.pic.material.color.setScalar(1 + s.pop * 0.8);
      s.frame.material.opacity = S.vis * (0.35 + s.pop * 0.65);
    }
  }
}
