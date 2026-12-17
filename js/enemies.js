import * as THREE from 'three';
import { CONFIG } from './config.js';
import { centerOf } from './level.js';
import { textTexture, lerp, rand, smooth } from './util.js';
import { hud } from './hud.js';
import { fx } from './fx.js';

const loader = new THREE.TextureLoader();
function loadTex(src) {
  const t = loader.load(src);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function aimFan(from, to, count, spread) {
  const base = new THREE.Vector3().subVectors(to, from).normalize();
  const side = new THREE.Vector3(-base.z, 0, base.x).normalize();
  const dirs = [];
  for (let i = 0; i < count; i++) {
    const k = count === 1 ? 0 : (i / (count - 1) - 0.5) * 2;
    dirs.push(base.clone().addScaledVector(side, k * spread).normalize());
  }
  return dirs;
}

// =====================================================================
//  ATTACKEN – von Minibossen und SITE gemeinsam genutzt.
//  src: { pos, center (Boden-Mitte), section (Raum), combat }, lvl: 1–3 (Intensität)
// =====================================================================
// Dezente Farb-Flashes pro Attacke – mehr Intensität, ohne zu blenden
const ATTACK_FLASH = {
  orbs: ['#ff2e63', 0.07], wave: ['#4af0ff', 0.1], doubleWave: ['#4af0ff', 0.12], beam: ['#ff2e63', 0.1],
  spiral: ['#b04dff', 0.1], rain: ['#ff5a2e', 0.09], glatze: ['#ffb000', 0.14], blizzard: ['#dff6ff', 0.12], lava: ['#ff7a00', 0.12],
};

export function doAttack(kind, src, player, lvl = 1) {
  const c = src.combat;
  const fl = ATTACK_FLASH[kind];
  if (fl) fx.flash(fl[0], fl[1], 180);
  const ground = () => new THREE.Vector3(src.pos.x, src.center.y, src.pos.z);
  switch (kind) {
    case 'orbs':
      for (const d of aimFan(src.pos, player.chest(), 2 + lvl, 0.45 + lvl * 0.1)) {
        c.spawnOrb(src.pos.clone(), d, { speed: 9 + lvl * 1.5, homing: 1.2, damage: 12 });
      }
      break;
    case 'wave':
      c.spawnWave(ground(), { speed: 14 + lvl * 1.5, max: 50, damage: 20 });
      break;
    case 'doubleWave':
      c.spawnWave(ground(), { speed: 15 + lvl, max: 50, damage: 20 });
      c.schedule(0.6, () => c.spawnWave(ground(), { speed: 15 + lvl, max: 50, damage: 20 }));
      break;
    case 'beam':
      c.spawnBeam(() => src.pos, { damage: 28, charge: 1.2 - lvl * 0.12 });
      if (lvl >= 3) c.schedule(0.9, () => c.spawnBeam(() => src.pos, { damage: 28, charge: 0.8 }));
      break;
    case 'spiral': {
      // Ball-Spirale: zielt auf Brusthöhe, dreht sich. Hinter Deckung oder durch die Lücken.
      const shots = 18 + lvl * 8, arms = lvl >= 2 ? 2 : 1, start = Math.random() * Math.PI * 2;
      for (let i = 0; i < shots; i++) {
        c.schedule(i * 0.065, () => {
          for (let k = 0; k < arms; k++) {
            const a = start + i * 0.32 + (k * Math.PI * 2) / arms;
            const dist = Math.max(4, Math.hypot(player.pos.x - src.pos.x, player.pos.z - src.pos.z));
            const dy = (player.pos.y + 1.1 - src.pos.y) / dist;
            c.spawnOrb(src.pos.clone(), new THREE.Vector3(Math.cos(a), dy, Math.sin(a)), { speed: 10 + lvl, homing: 0, damage: 8, size: 1.1, life: 5 });
          }
        });
      }
      fx.sfx('charge');
      break;
    }
    case 'rain': {
      // Einer zielt dahin, wo du gleich bist. Der Rest irgendwo in den Raum.
      const r = src.section, spots = [];
      const lead = 0.6;
      spots.push({ x: player.pos.x + (player.lastVel ? player.lastVel.x * lead : 0), y: player.pos.y, z: player.pos.z + (player.lastVel ? player.lastVel.z * lead : 0) });
      for (let i = 0; i < 3 + lvl * 2; i++) spots.push({ x: rand(r.x0 + 3, r.x1 - 3), y: r.y, z: rand(r.z0 + 3, r.z1 - 3) });
      c.spawnRain(spots, { delay: 1.05 - lvl * 0.1, damage: 18 });
      break;
    }
    case 'glatze': {
      // Die Glatzen-Rakete: groß, verfolgt dich, explodiert. Hält ein paar Treffer aus.
      const dir = new THREE.Vector3().subVectors(player.chest(), src.pos).normalize();
      c.spawnOrb(src.pos.clone(), dir, { face: 'glatze', size: 2.8, speed: 8 + lvl, homing: 2.1, hp: 4 + lvl, damage: 30, explode: true, life: 10 });
      hud.message('GLATZEN-RAKETE!', 1300);
      fx.sfx('charge');
      break;
    }
    case 'blizzard': {
      // Schneesturm: Wände aus Flocken fegen von einer Seite durch den Raum.
      // Die Wand, von der er kommt, leuchtet vorher weiß. Hinter eine Säule – oder im richtigen Moment springen.
      const r = src.section;
      const [dx, dz] = [[1, 0], [-1, 0], [0, 1], [0, -1]][Math.floor(Math.random() * 4)];
      const w = r.x1 - r.x0, d = r.z1 - r.z0;
      const wallX = dx > 0 ? r.x0 + 0.4 : dx < 0 ? r.x1 - 0.4 : (r.x0 + r.x1) / 2;
      const wallZ = dz > 0 ? r.z0 + 0.4 : dz < 0 ? r.z1 - 0.4 : (r.z0 + r.z1) / 2;
      const warn = new THREE.Mesh(
        dx ? new THREE.BoxGeometry(0.2, 5, d) : new THREE.BoxGeometry(w, 5, 0.2),
        new THREE.MeshBasicMaterial({ color: 0xdff6ff, transparent: true, opacity: 0.8, depthWrite: false }),
      );
      warn.position.set(wallX, r.y + 2.5, wallZ);
      c.add(c.effects, { mesh: warn, life: 1.1, max: 1.1, fade: true });
      hud.message('SCHNEESTURM – hinter eine Säule!', 1400);
      fx.sfx('charge');
      const rows = 1 + lvl, gap = 1.7, speed = 15 + lvl;
      const span = dx ? [r.z0 + 0.8, r.z1 - 0.8] : [r.x0 + 0.8, r.x1 - 0.8];
      const dir = new THREE.Vector3(dx, 0, dz);
      const life = (dx ? w : d) / speed + 0.3;
      for (let row = 0; row < rows; row++) {
        c.schedule(1.1 + row * 0.42, () => {
          const off = (row % 2) * gap / 2;
          for (let q = span[0] + off; q <= span[1]; q += gap) {
            for (const hgt of [0.7, 1.9]) {
              const pos = dx ? new THREE.Vector3(wallX + dx * 0.6, r.y + hgt, q) : new THREE.Vector3(q, r.y + hgt, wallZ + dz * 0.6);
              c.spawnOrb(pos, dir, { face: 'flake', size: 0.8, speed, homing: 0, damage: 9, life });
            }
          }
          if (row === 0) { fx.shake(0.25); fx.flash('#dff6ff', 0.15, 200); }
        });
      }
      break;
    }
    case 'lava':
      c.spawnLava(src.section, { count: 14 });
      c.schedule(1.4, () => doAttack('orbs', src, player, 2));
      break;
  }
}

// =====================================================================
//  MINIBOSS – schwebendes PNG. Optional mit Wutphase (rage).
// =====================================================================
export class Miniboss {
  constructor(scene, combat, cfg, section) {
    this.scene = scene;
    this.combat = combat;
    this.cfg = cfg;
    this.section = section;
    this.center = centerOf(section);
    this.hp = cfg.hp;
    this.maxHp = cfg.hp;
    this.alive = true;
    this.t = 0;
    this.attackCd = 1.5;
    this.flash = 0;
    this.raging = false;
    this.lastAttack = null;
    this.onDeath = null;

    const [w, h] = cfg.size || [6, 6];
    this.size = { w, h };
    const tex = cfg.image
      ? loadTex(cfg.image)
      : textTexture([cfg.name, '(PNG kommt noch)'], { w: 512, h: 512, bg: cfg.color, border: '#fff', font: 'bold 52px Impact, sans-serif' });
    this.mat = new THREE.SpriteMaterial({ map: tex });
    this.sprite = new THREE.Sprite(this.mat);
    this.sprite.scale.set(w, h, 1);
    this.sprite.position.copy(this.center).setY(this.center.y + 7.5);
    scene.add(this.sprite);
    this.pos = this.sprite.position;
    this.target = { center: this.pos, radius: Math.min(w, h) * 0.5, hit: (d, p) => this.hit(d, p) };
  }

  targets() { return this.alive ? [this.target] : []; }

  hit(dmg, point) {
    if (!this.alive) return false;
    this.hp -= dmg;
    this.flash = 0.06;
    this.combat.spark(point, 0xffffff, 0.3);
    const rage = this.cfg.rage;
    if (rage && !this.raging && this.hp <= this.maxHp * rage.at) this.enrage();
    // alle 10 % ein kleiner Flash
    const step = Math.floor((this.hp / this.maxHp) * 10);
    if (this.lastStep != null && step < this.lastStep && this.hp > 0) { fx.flash('#fff', 0.12, 160); fx.shake(0.2); }
    this.lastStep = step;
    if (this.hp <= 0) this.die();
    return true;
  }

  enrage() {
    this.raging = true;
    this.combat.clear();
    this.attackCd = 1.4;
    hud.big(`${Math.round((1 - this.hp / this.maxHp) * 100)}%`, this.cfg.rage.text, 2500);
    fx.flash('#ff2e63', 0.45, 500);
    fx.shake(0.9);
    fx.sfx('phase');
  }

  die() {
    this.alive = false;
    this.combat.explosion(this.pos, 9, 0xffffff);
    this.dispose();
    if (this.onDeath) this.onDeath();
  }

  dispose() {
    this.scene.remove(this.sprite);
  }

  update(dt, player) {
    if (!this.alive) return;
    const speed = this.raging ? 1.6 : 1;
    this.t += dt * speed;
    const t = this.t;
    // schwebt über den Säulen, damit Deckung Sinn ergibt
    this.pos.set(this.center.x + Math.sin(t * 0.55) * 10, this.center.y + 7.5 + Math.sin(t * 1.7) * 1, this.center.z + Math.cos(t * 0.4) * 10);
    const grow = this.raging ? (this.cfg.rage.scale ?? 1.3) + Math.sin(this.t * 8) * 0.03 : 1;
    this.sprite.scale.set(this.size.w * grow, this.size.h * grow, 1);
    this.target.radius = Math.min(this.size.w, this.size.h) * 0.5 * grow;
    this.flash -= dt;
    if (this.flash > 0) this.mat.color.setScalar(3);
    else if (this.raging) this.mat.color.setRGB(1, 0.55, 0.55);
    else this.mat.color.setScalar(1);

    this.attackCd -= dt;
    if (this.attackCd <= 0) {
      const rage = this.raging && this.cfg.rage;
      const list = (rage ? rage.attacks : this.cfg.attacks).filter(a => a !== this.lastAttack);
      const kind = list[Math.floor(Math.random() * list.length)];
      this.lastAttack = kind;
      const lvl = rage ? (rage.level ?? 3) : (this.cfg.level ?? 2);
      doAttack(kind, this, player, lvl);
      if (rage && rage.combo) {
        const rest = list.filter(a => a !== kind && a !== 'beam');
        const second = rest[Math.floor(Math.random() * rest.length)];
        if (second) this.combat.schedule(0.4, () => { if (this.alive) doAttack(second, this, player, lvl - 1); });
      }
      this.attackCd = rage ? rage.interval : this.cfg.interval;
    }
  }
}

// =====================================================================
//  SITE by COB3 (letzter Raum)
//  Mechanik: Er ist geschützt ("74,646 OBJECTS"). Zerstör die LDM-Pylonen,
//  dann ist er kurz verwundbar. Jede Phase braucht mindestens einen Zyklus.
// =====================================================================
export class Boss {
  constructor(scene, combat, section) {
    this.scene = scene;
    this.combat = combat;
    this.section = section;
    this.cfg = CONFIG.boss;
    this.center = centerOf(section);
    this.onDefeated = null;

    this.mat = new THREE.SpriteMaterial({ map: loadTex(this.cfg.image), fog: false });
    this.sprite = new THREE.Sprite(this.mat);
    scene.add(this.sprite);
    this.pos = this.sprite.position;

    // Schild
    const sg = new THREE.SphereGeometry(8.2, 32, 20);
    this.shield = new THREE.Group();
    this.shield.add(new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ color: 0x4af0ff, transparent: true, opacity: 0.1, depthWrite: false })));
    this.shield.add(new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ color: 0x4af0ff, wireframe: true, transparent: true, opacity: 0.25 })));
    const label = new THREE.Sprite(new THREE.SpriteMaterial({
      map: textTexture('OBJECTS: 74,646', { w: 512, h: 96, bg: null, fg: '#4af0ff', font: 'bold 56px Impact, sans-serif' }),
      depthWrite: false,
    }));
    label.scale.set(8, 1.5, 1);
    label.position.y = 9.5;
    this.shield.add(label);
    scene.add(this.shield);

    this.pylonGeo = new THREE.CylinderGeometry(0.7, 0.95, 3.2, 12);
    this.pylonTex = textTexture('LDM', { w: 256, h: 96, bg: null, fg: '#5dff6a', font: 'bold 70px Impact, sans-serif' });
    this.pylons = [];

    this.bossTarget = {
      center: this.pos,
      radius: 8.2,
      hit: (d, p) => this.hit(d, p),
    };
    this.reset();
  }

  reset() {
    for (const p of this.pylons) this.scene.remove(p.mesh);
    this.pylons = [];
    this.hp = this.cfg.hp;
    this.maxHp = this.cfg.hp;
    this.phase = 1;
    this.state = 'idle';
    this.t = 0;
    this.shielded = true;
    this.vulnerable = false;
    this.vulnT = 0;
    this.flash = 0;
    this.angle = Math.PI / 2;
    this.lastAttack = null;
    this.sprite.visible = false; // niemand soll ihn vorher sehen
    this.vulnCd = 2;
    this.mat.opacity = 1;
    this.mat.rotation = 0;
    this.mat.color.set(0xffffff);
    this.sprite.scale.set(30, 17, 1);
    this.pos.copy(this.center).setY(this.center.y + 28);
    this.shield.visible = false;
  }

  progress() { return 1 - Math.max(0, this.hp) / this.maxHp; }

  targets() {
    if (this.state !== 'fight') return [];
    this.bossTarget.radius = this.shielded ? 8.2 : 5;
    return [this.bossTarget, ...this.pylons.filter(p => p.alive)];
  }

  activate(short = false) {
    this.state = 'intro';
    this.introT = 0;
    this.introDur = short ? 1.2 : 3.2;
    this.sprite.visible = true;
    if (!short) hud.big(this.cfg.name, `by ${this.cfg.creator} · Extreme Demon`, 3000);
    fx.shake(short ? 0.3 : 0.8);
    fx.flash('#ff2e63', 0.35, 600);
    fx.sfx('phase');
  }

  // ------------------------------------------------- Schaden
  hit(dmg, point) {
    if (this.state !== 'fight') return false;
    if (this.shielded) {
      this.combat.spark(point, 0x4af0ff, 0.35);
      return 'shield';
    }
    this.combat.spark(point, 0xffffff, 0.35);
    this.flash = 0.06;
    this.hp -= dmg;
    const threshold = this.phase === 1 ? this.maxHp * 2 / 3 : this.phase === 2 ? this.maxHp / 3 : 0;
    if (this.phase < 3 && this.hp <= threshold) {
      this.hp = threshold;
      this.phase++;
      hud.big(`${Math.round(this.progress() * 100)}%`, this.cfg.phaseTexts[this.phase], 2500);
      fx.flash('#fff', 0.55, 600);
      fx.shake(1);
      fx.sfx('phase');
      this.endVulnerable(true);
    } else if (this.hp <= 0) {
      this.hp = 0;
      this.state = 'dying';
      this.dieT = 0;
      this.combat.clear();
      for (const p of this.pylons) this.scene.remove(p.mesh);
      this.pylons = [];
      this.shield.visible = false;
      hud.big('100%', 'LEVEL COMPLETE', 3000);
    }
    return true;
  }

  // ------------------------------------------------- Pylonen / Schild
  // Mögliche Plätze: auf den niedrigen Plattformen + freie Bodenstellen
  buildSpots() {
    const r = this.section, c = this.center, world = this.combat.world;
    const platforms = [], ground = [];
    for (const [x, z, , , h] of r.blocks || []) if (h <= 1.5) platforms.push({ x, y: r.y + h, z, high: true });
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      for (const rad of [9, 16, 23]) {
        const x = c.x + Math.cos(a) * rad, z = c.z + Math.sin(a) * rad;
        const inside = x > r.x0 + 2 && x < r.x1 - 2 && z > r.z0 + 2 && z < r.z1 - 5;
        // frei = keine Box zwischen Boden und 3 Einheiten darüber (mit 1,6 Abstand zur Seite)
        const free = !world.overlap(new THREE.Vector3(x - 1.6, r.y + 0.05, z - 1.6), new THREE.Vector3(x + 1.6, r.y + 3, z + 1.6));
        if (inside && free) ground.push({ x, y: r.y, z });
      }
    }
    this.spots = { platforms, ground };
  }

  pickSpots(n) {
    if (!this.spots) this.buildSpots();
    const shuffle = a => a.map(v => [Math.random(), v]).sort((p, q) => p[0] - q[0]).map(v => v[1]);
    // ab Phase 2 liegt mindestens ein Pylon oben auf einer Plattform
    const pool = [...shuffle(this.spots.platforms).slice(0, this.phase - 1), ...shuffle(this.spots.ground)];
    const chosen = [];
    for (const s of pool) {
      if (chosen.length >= n) break;
      if (chosen.every(q => Math.hypot(q.x - s.x, q.z - s.z) > 9)) chosen.push(s);
    }
    // Notfall: nie ohne Pylonen dastehen, sonst wäre der Boss unbesiegbar
    for (const s of [...this.spots.platforms, ...this.spots.ground]) {
      if (chosen.length >= n) break;
      if (!chosen.includes(s)) chosen.push(s);
    }
    if (!chosen.length) chosen.push({ x: this.center.x, y: this.center.y, z: this.center.z + 12 });
    return chosen;
  }

  spawnPylons() {
    for (const p of this.pylons) this.scene.remove(p.mesh);
    const n = 3 + this.phase;
    this.pylons = [];
    for (const spot of this.pickSpots(n)) {
      const mesh = new THREE.Mesh(this.pylonGeo, new THREE.MeshBasicMaterial({ color: 0x1f8f3a }));
      mesh.position.set(spot.x, spot.y + 1.6, spot.z);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.08, 8, 24), new THREE.MeshBasicMaterial({ color: 0x5dff6a }));
      ring.rotation.x = Math.PI / 2;
      mesh.add(ring);
      const lbl = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.pylonTex, depthWrite: false }));
      lbl.scale.set(2.4, 0.9, 1);
      lbl.position.y = 2.6;
      mesh.add(lbl);
      this.scene.add(mesh);
      const pylon = {
        mesh, ring, alive: true, hp: this.cfg.pylonHp,
        center: mesh.position, radius: 1.3,
        hit: (d, p) => {
          if (!pylon.alive) return false;
          pylon.hp -= d;
          this.combat.spark(p, 0x5dff6a, 0.3);
          if (pylon.hp <= 0) {
            pylon.alive = false;
            this.scene.remove(mesh);
            this.combat.explosion(mesh.position, 3, 0x5dff6a);
            fx.sfx('boom');
            fx.shake(0.3);
            fx.flash('#5dff6a', 0.15, 220);
            this.combat.spawnPickup('health', mesh.position);
            const left = this.pylons.filter(q => q.alive).length;
            if (left > 0) hud.message(`LDM-Pylon zerstört – noch ${left}`, 1500);
          }
          return true;
        },
      };
      this.pylons.push(pylon);
    }
  }

  startVulnerable() {
    this.shielded = false;
    this.vulnerable = true;
    this.vulnT = this.cfg.vulnerableTime;
    this.combat.clear();
    hud.big('LDM AKTIVIERT', 'Schild ist unten – JETZT DRAUF!', 2000);
    fx.flash('#4af0ff', 0.4, 500);
    fx.shake(0.6);
    fx.sfx('phase');
  }

  endVulnerable(phaseChange = false) {
    this.vulnerable = false;
    this.shielded = true;
    this.spawnPylons();
    this.attackCd = phaseChange ? 2.5 : 1.5;
    if (!phaseChange) hud.message('Schild wieder oben. Pylonen suchen!', 2200);
  }

  // ------------------------------------------------- Update
  update(dt, player) {
    this.t += dt;
    const t = this.t;
    this.flash -= dt;

    if (this.state === 'idle') {
      this.pos.set(this.center.x, this.center.y + 28 + Math.sin(t) * 0.8, this.center.z);
    } else if (this.state === 'intro') {
      this.introT += dt;
      const k = smooth(Math.min(1, this.introT / this.introDur));
      this.pos.set(this.center.x, this.center.y + lerp(28, 9, k), this.center.z);
      this.sprite.scale.set(lerp(30, 16, k), lerp(17, 9, k), 1);
      this.shield.visible = true;
      if (this.introT >= this.introDur) {
        this.state = 'fight';
        this.spawnPylons();
        this.attackCd = 1.2;
        hud.message('Er ist geschützt. Zerstör die grünen LDM-Pylonen!', 3500);
      }
    } else if (this.state === 'fight') {
      if (this.vulnerable) {
        this.vulnT -= dt;
        this.pos.y = lerp(this.pos.y, this.center.y + 4.6, 1 - Math.exp(-dt * 3));
        this.mat.color.setRGB(0.55, 0.55, 0.65);
        if (this.phase >= 2) {
          this.vulnCd -= dt;
          if (this.vulnCd <= 0) { doAttack('orbs', this, player, this.phase); this.vulnCd = 2.4; }
        }
        if (this.vulnT <= 0) this.endVulnerable();
      } else {
        this.angle += dt * (0.18 + this.phase * 0.06);
        const target = new THREE.Vector3(
          this.center.x + Math.cos(this.angle) * 10,
          this.center.y + 9 + Math.sin(t * 1.3) * 0.8,
          this.center.z + Math.sin(this.angle) * 10,
        );
        this.pos.lerp(target, 1 - Math.exp(-dt * 2));
        this.mat.color.set(this.phase === 3 ? 0xff7a7a : 0xffffff);

        this.attackCd -= dt;
        if (this.attackCd <= 0) {
          this.attack(player);
          this.attackCd = [1.8, 1.45, 1.15][this.phase - 1];
        }
        if (this.pylons.length && this.pylons.every(p => !p.alive)) this.startVulnerable();
      }
      if (this.flash > 0) this.mat.color.setScalar(3);
      for (const p of this.pylons) p.ring.position.y = Math.sin(t * 3 + p.center.x) * 0.8;
    } else if (this.state === 'dying') {
      this.dieT += dt;
      this.mat.rotation += dt * (1 + this.dieT * 5);
      const s = 1 + this.dieT * 0.4;
      this.sprite.scale.set(16 * s, 9 * s, 1);
      this.pos.x = this.center.x + (Math.random() - 0.5) * this.dieT;
      this.mat.color.setScalar(Math.floor(this.dieT * 12) % 2 ? 3 : 1);
      if (Math.random() < 0.08) { fx.sfx('boom'); fx.shake(0.4); }
      if (Math.random() < 0.3) this.combat.explosion(this.pos.clone().add(new THREE.Vector3(rand(-6, 6), rand(-3, 3), rand(-2, 2))), 3, 0xffd400);
      if (this.dieT > 3.2) {
        this.state = 'dead';
        this.sprite.visible = false;
        this.combat.explosion(this.pos, 20, 0xffffff);
        fx.flash('#fff', 0.9, 1200);
        fx.shake(1.2);
        fx.sfx('boom');
        if (this.onDefeated) this.onDefeated();
      }
    }

    this.shield.position.copy(this.pos);
    this.shield.visible = (this.state === 'intro' || this.state === 'fight') && this.shielded;
    this.shield.rotation.y += dt * 0.4;
  }

  attack(player) {
    const pools = {
      1: ['wave', 'orbs', 'rain', 'spiral', 'combo'],
      2: ['wave', 'orbs', 'beam', 'doubleWave', 'spiral', 'rain', 'glatze', 'combo', 'combo'],
      3: ['orbs', 'beam', 'doubleWave', 'lava', 'spiral', 'rain', 'glatze', 'blizzard', 'combo', 'combo'],
    };
    const pool = pools[this.phase].filter(a => a !== this.lastAttack);
    const kind = pool[Math.floor(Math.random() * pool.length)];
    this.lastAttack = kind;
    const lvl = this.phase + 1; // SITE ist immer eine Stufe härter als die Minibosse
    if (kind === 'combo') {
      // zwei Attacken fast gleichzeitig
      const combos = this.phase === 1
        ? [['wave', 'orbs'], ['rain', 'orbs'], ['spiral', 'wave']]
        : [['wave', 'orbs'], ['rain', 'spiral'], ['beam', 'rain'], ['doubleWave', 'glatze'], ['spiral', 'wave'], ['beam', 'orbs']];
      const [a, b] = combos[Math.floor(Math.random() * combos.length)];
      doAttack(a, this, player, lvl);
      this.combat.schedule(0.35, () => doAttack(b, this, player, lvl));
    } else {
      doAttack(kind, this, player, lvl);
    }
  }
}
