import * as THREE from 'three';
import { CONFIG } from './config.js';
import { clamp } from './util.js';
import { hud } from './hud.js';
import { moveHorizontal, moveVertical } from './physics.js';
import { fx } from './fx.js';

const P = CONFIG.player;
const W = CONFIG.weapons;

export class Player {
  constructor(camera, combat) {
    this.camera = camera;
    this.combat = combat;
    camera.rotation.order = 'YXZ';
    this.pos = new THREE.Vector3();
    this.vy = 0;
    this.yaw = 0;
    this.pitch = 0;
    this.maxHp = P.hp;
    this.hp = P.hp;
    this.alive = true;
    this.onGround = true;
    this.iframes = 0;
    this.dashT = 0;
    this.dashCd = 0;
    this.dashDir = new THREE.Vector3();
    this.fireCd = 0;
    this.recoil = 0;
    this.eyeOffset = 0;
    this.owned = ['blaster'];
    this.current = 'blaster';
    this._chest = new THREE.Vector3();
    this.buildGuns();
    this.respawn(new THREE.Vector3(0, 0, 4), 0);
  }

  buildGuns() {
    this.guns = {};
    const holder = new THREE.Group();
    holder.position.set(0.32, -0.3, -0.55);
    this.camera.add(holder);
    this.gunHolder = holder;
    const mk = (geo, color) => new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color }));

    const blaster = new THREE.Group();
    blaster.add(mk(new THREE.BoxGeometry(0.12, 0.14, 0.45), 0x222233));
    const bl = mk(new THREE.BoxGeometry(0.05, 0.05, 0.2), W.blaster.color);
    bl.position.set(0, 0.03, -0.3);
    blaster.add(bl);

    const shotgun = new THREE.Group();
    shotgun.add(mk(new THREE.BoxGeometry(0.2, 0.14, 0.5), 0x3a2a10));
    for (const x of [-0.05, 0.05]) {
      const b = mk(new THREE.CylinderGeometry(0.04, 0.04, 0.35, 8), W.shotgun.color);
      b.rotation.x = Math.PI / 2;
      b.position.set(x, 0.04, -0.35);
      shotgun.add(b);
    }

    const rocket = new THREE.Group();
    const tube = mk(new THREE.CylinderGeometry(0.11, 0.11, 0.8, 12), 0x2a1020);
    tube.rotation.x = Math.PI / 2;
    rocket.add(tube);
    const tip = mk(new THREE.CylinderGeometry(0.13, 0.13, 0.08, 12), W.rocket.color);
    tip.rotation.x = Math.PI / 2;
    tip.position.z = -0.42;
    rocket.add(tip);

    Object.assign(this.guns, { blaster, shotgun, rocket });
    this.muzzleFlash = new THREE.PointLight(0xffffff, 0, 8, 2);
    this.muzzleFlash.position.set(0, 0.05, -0.7);
    holder.add(this.muzzleFlash);
    for (const g of Object.values(this.guns)) { g.visible = false; holder.add(g); }
    this.guns[this.current].visible = true;
  }

  respawn(at, yaw = 0) {
    this.pos.copy(at);
    this.vy = 0;
    this.yaw = yaw;
    this.pitch = 0;
    this.hp = this.maxHp;
    this.alive = true;
    this.iframes = 1;
    this.dashT = 0;
    this.eyeOffset = 0;
    this.syncCamera();
    hud.hp(this.hp, this.maxHp);
    this.updateWeaponHud();
  }

  chest() { return this._chest.set(this.pos.x, this.pos.y + 1.1, this.pos.z); }

  damage(n, continuous = false) {
    if (!this.alive) return;
    if (!continuous) {
      if (this.iframes > 0 || this.dashT > 0) return; // Dash macht kurz unverwundbar
      this.iframes = 0.45;
      hud.damage();
      fx.shake(0.35 + n / 60);
      fx.sfx('hurt');
    } else if (Math.random() < 0.15) {
      hud.damage();
    }
    this.hp -= n;
    hud.hp(this.hp, this.maxHp);
    if (this.hp <= 0) this.alive = false;
  }

  heal(n) {
    this.hp = Math.min(this.maxHp, this.hp + n);
    hud.hp(this.hp, this.maxHp);
    hud.message(`+${n} HP`, 900);
    fx.sfx('pickup');
  }

  giveWeapon(id) {
    if (!this.owned.includes(id)) this.owned.push(id);
    this.owned.sort((a, b) => W[a].slot - W[b].slot);
    this.switchTo(id);
    hud.big('NEUE WAFFE', `${W[id].name}  [${W[id].slot}]`, 2200);
    fx.sfx('pickup');
    fx.flash('#fff', 0.3, 300);
  }

  switchTo(id) {
    if (!this.owned.includes(id)) return;
    this.guns[this.current].visible = false;
    this.current = id;
    this.guns[id].visible = true;
    this.fireCd = Math.max(this.fireCd, 0.15);
    this.updateWeaponHud();
  }

  updateWeaponHud() {
    hud.weapons(this.owned.map(id => ({ id, ...W[id] })), this.current);
  }

  forward(out = new THREE.Vector3()) {
    return out.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
  }

  update(dt, input, world) {
    // Umschauen
    const sens = P.mouseSensitivity * (this.sensFactor ?? 1);
    // pro Frame begrenzen, damit ein verirrter Sprung nie eine halbe Drehung macht
    const dx = clamp(input.dx, -900, 900), dy = clamp(input.dy, -900, 900);
    this.yaw = (this.yaw - dx * sens) % (Math.PI * 2);
    this.pitch = clamp(this.pitch - dy * sens, -1.5, 1.5);

    // Waffen wechseln
    for (const id of this.owned) if (input.pressed.has('Digit' + W[id].slot)) this.switchTo(id);
    if (input.wheel) {
      const i = this.owned.indexOf(this.current);
      this.switchTo(this.owned[(i + Math.sign(input.wheel) + this.owned.length) % this.owned.length]);
    }

    // Laufen
    const k = input.keys;
    const f = (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0);
    const s = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0);
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    const wish = new THREE.Vector3(-sin * f + cos * s, 0, -cos * f - sin * s);
    if (wish.lengthSq() > 0) wish.normalize();

    this.dashCd -= dt;
    this.dashT -= dt;
    if (input.pressed.has('ShiftLeft') || input.pressed.has('ShiftRight')) {
      if (this.dashCd <= 0) {
        this.dashDir.copy(wish.lengthSq() > 0 ? wish : new THREE.Vector3(-sin, 0, -cos));
        this.dashT = P.dashTime;
        this.dashCd = P.dashCooldown;
        fx.sfx('blaster');
      }
    }
    hud.dash(this.dashCd <= 0);

    const vel = this.dashT > 0 ? this.dashDir.clone().multiplyScalar(P.dashSpeed) : wish.multiplyScalar(P.speed);
    this.lastVel = vel; // für vorausschauende Attacken

    // Laufen mit Kollision + Treppensteigen
    const yBefore = this.pos.y;
    moveHorizontal(world, this.pos, vel.x * dt, vel.z * dt);
    const stepped = this.pos.y - yBefore;

    // Springen + Schwerkraft
    this.coyote = this.onGround ? 0.1 : (this.coyote || 0) - dt; // kurz nach der Kante darf man noch springen
    if (input.pressed.has('Space') && this.coyote > 0) { this.vy = P.jump; this.onGround = false; this.coyote = 0; }
    if (!input.keys.has('Space') && this.vy > 3.5) this.vy = 3.5; // kurz tippen = kleiner Sprung
    this.vy -= P.gravity * dt;
    const res = moveVertical(world, this.pos, this.vy * dt);
    if (res.onGround || res.hitHead) this.vy = 0;
    this.onGround = res.onGround;

    // Sicherheitsnetz, falls man doch irgendwo rausfällt
    if (this.pos.y < -40) this.alive = false;

    this.iframes -= dt;
    // Kamera beim Treppensteigen weich nachziehen
    if (stepped > 0) this.eyeOffset -= stepped;
    this.eyeOffset *= Math.exp(-dt * 18);
    this.syncCamera(fx.step(dt));

    // Waffe: Rückstoß + Wackeln beim Laufen
    this.recoil = Math.max(0, this.recoil - dt * 6);
    this.muzzleFlash.intensity *= Math.exp(-dt * 30);
    const bob = wish.lengthSq() > 0 && this.onGround ? Math.sin(performance.now() / 90) * 0.012 : 0;
    this.gunHolder.position.set(0.32, -0.3 + bob + this.recoil * 0.03, -0.55 + this.recoil * 0.12);
    this.gunHolder.rotation.x = this.recoil * 0.25;

    // Schießen
    this.fireCd -= dt;
    if ((input.mouseDown || input.keys.has('KeyF')) && this.fireCd <= 0) {
      this.fire();
      this.fireCd = 1 / W[this.current].rate;
    }
  }

  syncCamera(shake = { x: 0, y: 0, roll: 0 }) {
    this.camera.position.set(this.pos.x, this.pos.y + 1.6 + this.eyeOffset, this.pos.z);
    // Dash = kurz breiteres Sichtfeld
    const fov = this.dashT > 0 ? 88 : 78;
    if (Math.abs(this.camera.fov - fov) > 0.1) {
      this.camera.fov += (fov - this.camera.fov) * 0.3;
      this.camera.updateProjectionMatrix();
    }
    this.camera.rotation.set(this.pitch + shake.y, this.yaw + shake.x, shake.roll);
    this.camera.updateMatrixWorld();
  }

  fire() {
    const w = W[this.current];
    const origin = this.camera.position.clone();
    const fwd = this.forward();
    const muzzle = new THREE.Vector3(0, 0.02, -0.55).applyMatrix4(this.gunHolder.matrixWorld);
    this.recoil = 1;
    fx.sfx(this.current);
    fx.shake(this.current === 'blaster' ? 0.04 : 0.22);
    this.muzzleFlash.intensity = this.current === 'blaster' ? 6 : 14;
    this.muzzleFlash.color.set(w.color);

    if (w.projectile) {
      this.combat.spawnRocket(origin.clone().addScaledVector(fwd, 0.9), fwd, w);
      return;
    }

    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
    let hit = false, shield = false;
    for (let i = 0; i < w.pellets; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * w.spread;
      const dir = fwd.clone().addScaledVector(right, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r).normalize();
      const res = this.combat.raycast(origin, dir);
      if (res.target) {
        const out = res.target.hit(w.damage, res.point);
        if (out === 'shield') shield = true; else if (out) hit = true;
      }
      this.combat.tracer(muzzle, res.point, w.color);
    }
    if (hit || shield) hud.hitmarker(!hit && shield);
    if (hit) fx.sfx('hit'); else if (shield) fx.sfx('shield');
  }
}
