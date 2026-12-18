import * as THREE from 'three';
import { raySphere, distToSegment } from './util.js';
import { hud } from './hud.js';
import { fx } from './fx.js';
import { CONFIG } from './config.js';
import { makeCan } from './props.js';

const UP = new THREE.Vector3(0, 1, 0);

// Heil-Items: Monster White, Marbles, Baby-Lolli
function healMesh(id) {
  if (id === 'marbles') {
    const g = new THREE.Group();
    const cols = [0x4af0ff, 0xff2e63, 0xffd400, 0x5dff6a];
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 10), new THREE.MeshStandardMaterial({ color: cols[i], roughness: 0.1, metalness: 0.3, emissive: cols[i], emissiveIntensity: 0.35 }));
      const a = (i / 4) * Math.PI * 2;
      m.position.set(Math.cos(a) * 0.22, i === 3 ? 0.22 : -0.05, Math.sin(a) * 0.22);
      g.add(m);
    }
    return g;
  }
  if (id === 'lolli') {
    const g = new THREE.Group();
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const x = c.getContext('2d');
    for (let r = 64; r > 0; r -= 8) { x.fillStyle = (r / 8) % 2 ? '#ff5fa2' : '#fff'; x.beginPath(); x.arc(64, 64, r, 0, Math.PI * 2); x.fill(); }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.12, 24), [
      new THREE.MeshBasicMaterial({ color: 0xff5fa2 }), new THREE.MeshBasicMaterial({ map: tex }), new THREE.MeshBasicMaterial({ map: tex }),
    ]);
    disc.rotation.x = Math.PI / 2;
    disc.position.y = 0.25;
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.7), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    stick.position.y = -0.3;
    g.add(disc, stick);
    return g;
  }
  const can = makeCan(1.1); // Monster White
  can.children.forEach(c => { c.position.y -= 0.4; });
  return can;
}
const _v = new THREE.Vector3();

// Verwaltet alles, was fliegt, explodiert oder weh tut.
export class Combat {
  constructor(scene, world) {
    this.scene = scene;
    this.world = world;
    this.player = null;
    this.enemies = [];
    this.orbs = [];
    this.waves = [];
    this.beams = [];
    this.lavas = [];
    this.rockets = [];
    this.pickups = [];
    this.effects = [];
    this.tasks = [];
    this.rains = [];

    // Gesichter für die Bälle
    const loader = new THREE.TextureLoader();
    this.faces = {};
    for (const name of CONFIG.balls) {
      const tex = loader.load(`assets/img/balls/${name}.png`);
      tex.colorSpace = THREE.SRGBColorSpace;
      this.faces[name] = new THREE.SpriteMaterial({ map: tex });
    }
    this.faces.flake = new THREE.SpriteMaterial({ map: flakeTexture() });
    this.normalFaces = CONFIG.balls.filter(n => n !== 'glatze');
    this.props = [];
    this.ringGeo = new THREE.RingGeometry(1.7, 2.2, 40).rotateX(-Math.PI / 2);

    this.orbGeo = new THREE.SphereGeometry(0.45, 14, 10);
    this.orbMat = new THREE.MeshBasicMaterial({ color: 0xff2e63 });
    this.orbCore = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.waveGeo = new THREE.CylinderGeometry(1, 1, 0.9, 64, 1, true).translate(0, 0.45, 0);
    this.beamGeo = new THREE.CylinderGeometry(1, 1, 1, 10, 1, true).translate(0, 0.5, 0);
    this.sparkGeo = new THREE.SphereGeometry(1, 8, 6);
  }

  // --------------------------------------------------- Allgemein
  schedule(delay, fn) { this.tasks.push({ t: delay, fn }); }

  add(list, obj) { list.push(obj); if (obj.mesh) this.scene.add(obj.mesh); return obj; }

  removeDead(list) {
    for (const o of list) if (o.dead && o.mesh) this.scene.remove(o.mesh);
    return list.filter(o => !o.dead);
  }

  // Alles entfernen (Tod / Neustart). Pickups bleiben liegen.
  clear() {
    for (const list of [this.orbs, this.waves, this.beams, this.lavas, this.rockets, this.effects]) {
      for (const o of list) { o.dead = true; if (o.mesh) this.scene.remove(o.mesh); }
    }
    for (const r of this.rains) { this.scene.remove(r.ring); this.scene.remove(r.ball); }
    this.orbs = []; this.waves = []; this.beams = []; this.lavas = []; this.rockets = []; this.effects = []; this.rains = [];
    this.tasks = [];
  }

  // Alles, worauf der Spieler schießen kann
  shootables() {
    const list = [];
    for (const e of this.enemies) list.push(...e.targets());
    for (const o of this.orbs) list.push(o);
    for (const p of this.props) list.push(p.target);
    return list;
  }

  raycast(origin, dir, maxT = 150) {
    let best = { t: this.world.raycast(origin, dir, maxT), target: null };
    for (const s of this.shootables()) {
      const t = raySphere(origin, dir, s.center, s.radius);
      if (t >= 0 && t < best.t) best = { t, target: s };
    }
    best.point = origin.clone().addScaledVector(dir, best.t);
    return best;
  }

  // --------------------------------------------------- Gegner-Attacken
  // Ein Ball mit Gesicht. face: Name aus CONFIG.balls (sonst zufällig).
  // explode: Explosion beim Aufprall (Glatzen-Rakete), hp: so viele Treffer hält er aus.
  spawnOrb(pos, dir, { speed = 10, homing = 1.2, damage = 12, life = 7, face = null, size = 1.3, hp = 1, explode = false } = {}) {
    const name = face || this.normalFaces[Math.floor(Math.random() * this.normalFaces.length)];
    const mesh = new THREE.Sprite(this.faces[name] || this.orbMat);
    mesh.scale.setScalar(size);
    mesh.position.copy(pos);
    const orb = {
      mesh, damage, homing, speed, life, hp, explode, size,
      vel: dir.clone().normalize().multiplyScalar(speed),
      center: mesh.position,
      radius: size * 0.5 + 0.2,
      spin: (Math.random() - 0.5) * 8,
      hit: () => {
        orb.hp -= 1;
        this.spark(orb.mesh.position, 0xff2e63, 0.4 * size);
        if (orb.hp <= 0) {
          orb.dead = true;
          this.explosion(orb.mesh.position, size * 1.2, 0xff2e63);
          if (explode) fx.sfx('boom');
        }
        return true;
      },
    };
    return this.add(this.orbs, orb);
  }

  // Ball-Regen: rote Ringe zeigen, wo es gleich einschlägt. Raus da!
  spawnRain(spots, { delay = 0.9, damage = 18 } = {}) {
    for (const p of spots) {
      const ring = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ color: 0xff2e63, transparent: true, opacity: 0.8, depthWrite: false }));
      ring.position.set(p.x, p.y + 0.05, p.z);
      const name = this.normalFaces[Math.floor(Math.random() * this.normalFaces.length)];
      const ball = new THREE.Sprite(this.faces[name]);
      ball.scale.setScalar(2.2);
      ball.position.set(p.x, p.y + 22, p.z);
      this.scene.add(ring);
      this.scene.add(ball);
      this.rains.push({ ring, ball, x: p.x, y: p.y, z: p.z, t: 0, delay, damage });
    }
  }

  // Bodenwelle: wächst vom Zentrum aus. Drüberspringen!
  spawnWave(center, { speed = 12, max = 45, damage = 20, color = 0xff2e63 } = {}) {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.65, side: THREE.DoubleSide, depthWrite: false });
    const mesh = new THREE.Mesh(this.waveGeo, mat);
    mesh.position.set(center.x, center.y + 0.01, center.z);
    mesh.scale.set(0.1, 1, 0.1);
    fx.shake(0.18);
    return this.add(this.waves, { mesh, y: center.y, r: 0.1, speed, max, damage, hitDone: false });
  }

  // Laser: zielt erst (rote Linie folgt dir), rastet ein (blinkt), feuert. Seitlich ausweichen!
  spawnBeam(originFn, { damage = 30, charge = 1.3, lock = 0.4, fire = 0.35, track = 2.5 } = {}) {
    const mat = new THREE.MeshBasicMaterial({ color: 0xff2e63, transparent: true, opacity: 0.6, depthWrite: false });
    const mesh = new THREE.Mesh(this.beamGeo, mat);
    const p = this.player;
    fx.sfx('charge');
    const beam = {
      mesh, damage, charge, lock, fire, track, originFn, t: 0, hitDone: false,
      aim: p.chest().clone(),
      origin: originFn().clone(),
    };
    return this.add(this.beams, beam);
  }

  // Lava-Felder: Kacheln blinken erst, dann brennen sie.
  spawnLava(section, { count = 12, tile = 10, warn = 1.3, active = 2.6, dps = 35 } = {}) {
    const fy = section.y;
    const cols = Math.floor((section.x1 - section.x0) / tile);
    const rows = Math.floor((section.z1 - section.z0) / tile);
    const cells = [];
    for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) cells.push([c, r]);
    cells.sort(() => Math.random() - 0.5);
    for (const [c, r] of cells.slice(0, count)) {
      const x0 = section.x0 + c * tile, z0 = section.z0 + r * tile;
      const mat = new THREE.MeshBasicMaterial({ color: 0xff3a00, transparent: true, opacity: 0.2, depthWrite: false });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(tile - 0.3, tile - 0.3), mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(x0 + tile / 2, fy + 0.03, z0 + tile / 2);
      this.add(this.lavas, { mesh, y: fy, x0, z0, x1: x0 + tile, z1: z0 + tile, warn, active, dps, t: 0 });
    }
  }

  // --------------------------------------------------- Spieler-Waffen
  spawnRocket(pos, dir, w) {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.25, 10, 8), new THREE.MeshBasicMaterial({ color: w.color }));
    mesh.position.copy(pos);
    return this.add(this.rockets, { mesh, vel: dir.clone().multiplyScalar(w.speed), w, life: 4 });
  }

  explode(pos, w, direct) {
    this.explosion(pos, w.radius, 0xff8a00);
    fx.sfx('boom');
    const near = pos.distanceTo(this.player.chest());
    fx.shake(Math.max(0.12, 0.7 - near / 30));
    if (near < 25) fx.flash('#ff8a00', 0.12 * (1 - near / 25) + 0.04, 160);
    let hitAny = false, shield = false;
    for (const s of this.shootables()) {
      const d = s.center.distanceTo(pos) - s.radius;
      let dmg = 0;
      if (s === direct) dmg = w.damage;
      else if (d < w.radius) dmg = w.splash * (1 - Math.max(0, d) / w.radius);
      if (dmg > 0) {
        const r = s.hit(dmg, pos);
        if (r === 'shield') shield = true; else if (r) hitAny = true;
      }
    }
    if (hitAny || shield) hud.hitmarker(!hitAny && shield);
  }

  // --------------------------------------------------- Pickups
  spawnPickup(kind, pos, data = {}) {
    let mesh;
    if (kind === 'health') {
      data.item ||= CONFIG.heals.items[0];
      mesh = healMesh(data.item.id);
    } else {
      mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: data.color ?? 0xffffff, wireframe: true }));
      const inner = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, 0.55), new THREE.MeshBasicMaterial({ color: data.color ?? 0xffffff }));
      mesh.add(inner);
    }
    mesh.position.set(pos.x, pos.y + 1.1, pos.z);
    return this.add(this.pickups, { mesh, kind, data, baseY: pos.y + 1.1, t: Math.random() * 6 });
  }

  // --------------------------------------------------- Effekte
  tracer(from, to, color) {
    const geo = new THREE.BufferGeometry().setFromPoints([from, to]);
    const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 1 });
    this.add(this.effects, { mesh: new THREE.Line(geo, mat), life: 0.07, max: 0.07, fade: true });
  }

  spark(pos, color, size = 0.3) {
    const mesh = new THREE.Mesh(this.sparkGeo, new THREE.MeshBasicMaterial({ color, transparent: true }));
    mesh.position.copy(pos);
    mesh.scale.setScalar(size);
    this.add(this.effects, { mesh, life: 0.15, max: 0.15, fade: true, grow: size * 2 });
  }

  explosion(pos, radius, color) {
    const mesh = new THREE.Mesh(this.sparkGeo, new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false }));
    mesh.position.copy(pos);
    mesh.scale.setScalar(0.3);
    this.add(this.effects, { mesh, life: 0.35, max: 0.35, fade: true, grow: radius });
  }

  // --------------------------------------------------- Update
  update(dt) {
    const p = this.player;
    const chest = p.chest();

    for (const task of this.tasks) { task.t -= dt; if (task.t <= 0) { task.done = true; task.fn(); } }
    this.tasks = this.tasks.filter(t => !t.done);

    // Orbs: lenken leicht auf dich zu. Abschießbar!
    for (const o of this.orbs) {
      o.life -= dt;
      _v.subVectors(chest, o.mesh.position).normalize().multiplyScalar(o.speed);
      o.vel.lerp(_v, Math.min(1, o.homing * dt)).setLength(o.speed);
      o.mesh.position.addScaledVector(o.vel, dt);
      const hitPlayer = o.mesh.position.distanceTo(chest) < o.radius + 0.35;
      const hitWall = !hitPlayer && this.world.pointBlocked(o.mesh.position, 0.2); // Deckung!
      if (hitPlayer || hitWall || o.life <= 0) {
        o.dead = true;
        if (o.explode) {
          this.explosion(o.mesh.position, 3.5, 0xff8a00);
          fx.sfx('boom');
          const d = o.mesh.position.distanceTo(chest);
          if (d < 3.5) p.damage(o.damage * (hitPlayer ? 1 : 0.6));
          fx.shake(Math.max(0.15, 0.9 - d / 20));
        } else {
          if (hitPlayer) p.damage(o.damage);
          this.spark(o.mesh.position, 0xff2e63, 0.7);
        }
      }
    }
    this.orbs = this.removeDead(this.orbs);

    // Ball-Regen
    for (const r of this.rains) {
      r.t += dt;
      const k = Math.min(1, r.t / r.delay);
      r.ball.position.y = r.y + 1.1 + 22 * (1 - k * k);
      r.ring.material.opacity = 0.4 + 0.5 * (Math.floor(r.t * 12) % 2);
      r.ring.scale.setScalar(1.15 - 0.15 * k);
      if (k >= 1) {
        r.dead = true;
        this.scene.remove(r.ring);
        this.scene.remove(r.ball);
        this.explosion(new THREE.Vector3(r.x, r.y + 1, r.z), 2.6, 0xff2e63);
        const dh = Math.hypot(p.pos.x - r.x, p.pos.z - r.z);
        if (dh < 2.4 && p.pos.y - r.y < 2) p.damage(r.damage);
        if (dh < 14) fx.shake(0.25 * (1 - dh / 14));
      }
    }
    this.rains = this.rains.filter(r => !r.dead);

    // Bodenwellen
    for (const w of this.waves) {
      w.r += w.speed * dt;
      w.mesh.scale.set(w.r, 1, w.r);
      w.mesh.material.opacity = 0.65 * Math.min(1, (w.max - w.r) / 6);
      const d = Math.hypot(p.pos.x - w.mesh.position.x, p.pos.z - w.mesh.position.z);
      const feet = p.pos.y - w.y; // auf einer Plattform oder in der Luft = sicher
      if (!w.hitDone && Math.abs(d - w.r) < 0.6 && feet < 0.85 && feet > -0.5) { w.hitDone = true; p.damage(w.damage); }
      if (w.r >= w.max) w.dead = true;
    }
    this.waves = this.removeDead(this.waves);

    // Laser
    for (const b of this.beams) {
      b.t += dt;
      const mat = b.mesh.material;
      let radius = 0.05;
      if (b.t < b.charge) {
        b.origin.copy(b.originFn());
        b.aim.lerp(chest, Math.min(1, b.track * dt));
        mat.opacity = 0.5;
      } else if (b.t < b.charge + b.lock) {
        mat.opacity = Math.floor(b.t * 20) % 2 ? 1 : 0.2;
        mat.color.set(0xffffff);
      } else if (b.t < b.charge + b.lock + b.fire) {
        radius = 0.8;
        mat.opacity = 0.9;
        mat.color.set(0xff2e63);
      } else {
        b.dead = true;
      }
      // Laser endet an der ersten Wand/Säule → hinter Deckung bist du sicher
      const dir = _v.subVectors(b.aim, b.origin).normalize();
      const len = this.world.raycast(b.origin, dir, 120);
      if (radius > 0.5 && !b.hitDone) {
        b.hitDone = true;
        fx.sfx('laser');
        fx.shake(0.35);
        fx.flash('#ff2e63', 0.18, 200);
        const end = b.origin.clone().addScaledVector(dir, len);
        if (distToSegment(chest, b.origin, end) < 1.25) p.damage(b.damage);
      }
      b.mesh.position.copy(b.origin);
      b.mesh.quaternion.setFromUnitVectors(UP, dir);
      b.mesh.scale.set(radius, len, radius);
    }
    this.beams = this.removeDead(this.beams);

    // Lava
    for (const l of this.lavas) {
      l.t += dt;
      const mat = l.mesh.material;
      if (l.t < l.warn) {
        mat.opacity = 0.15 + 0.25 * (Math.floor(l.t * 8) % 2);
      } else if (l.t < l.warn + l.active) {
        mat.opacity = 0.75;
        mat.color.set(0xff6a00);
        if (p.pos.y - l.y < 0.2 && p.pos.y - l.y > -0.5 && p.pos.x > l.x0 && p.pos.x < l.x1 && p.pos.z > l.z0 && p.pos.z < l.z1) p.damage(l.dps * dt, true);
      } else {
        mat.opacity -= dt * 2;
        if (mat.opacity <= 0) l.dead = true;
      }
    }
    this.lavas = this.removeDead(this.lavas);

    // Raketen
    for (const r of this.rockets) {
      r.life -= dt;
      const prev = r.mesh.position.clone();
      r.mesh.position.addScaledVector(r.vel, dt);
      if (Math.random() < 0.6) this.spark(prev, 0xffa040, 0.15);
      const dir = r.vel.clone().normalize();
      const step = r.vel.length() * dt;
      let direct = null;
      let hitT = this.world.raycast(prev, dir, step);
      for (const s of this.shootables()) {
        const t = raySphere(prev, dir, s.center, s.radius);
        if (t >= 0 && t <= hitT) { direct = s; hitT = t; }
      }
      if (direct || hitT < step || r.life <= 0) {
        r.dead = true;
        this.explode(prev.addScaledVector(dir, Math.max(0, hitT - 0.2)), r.w, direct);
      }
    }
    this.rockets = this.removeDead(this.rockets);

    // Pickups
    for (const k of this.pickups) {
      k.t += dt;
      k.mesh.rotation.y += dt * 2;
      k.mesh.position.y = k.baseY + Math.sin(k.t * 3) * 0.2;
      if (Math.hypot(p.pos.x - k.mesh.position.x, p.pos.z - k.mesh.position.z) < 1.4 && Math.abs(p.pos.y + 1 - k.baseY) < 1.8) {
        if (k.kind === 'health') {
          if (p.hp < p.maxHp) { p.heal(k.data.item.hp); k.dead = true; hud.message(k.data.item.text, 1500); fx.sfx('pickup'); }
        } else {
          p.giveWeapon(k.data.weapon);
          k.dead = true;
        }
      }
    }
    this.pickups = this.removeDead(this.pickups);

    // Effekte
    for (const e of this.effects) {
      e.life -= dt;
      const k = Math.max(0, e.life / e.max);
      if (e.fade) e.mesh.material.opacity = k;
      if (e.grow) e.mesh.scale.setScalar(e.grow * (1 - k * 0.7));
      if (e.life <= 0) {
        e.dead = true;
        if (e.mesh.geometry !== this.sparkGeo) e.mesh.geometry.dispose();
        e.mesh.material.dispose();
      }
    }
    this.effects = this.removeDead(this.effects);
  }
}

// Schneeflocke für Black Blizzards Schneesturm
function flakeTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  grd.addColorStop(0, 'rgba(255,255,255,0.9)');
  grd.addColorStop(1, 'rgba(160,220,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  g.strokeStyle = '#fff';
  g.lineWidth = 4;
  g.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    g.beginPath();
    g.moveTo(32, 32);
    g.lineTo(32 + Math.cos(a) * 26, 32 + Math.sin(a) * 26);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
