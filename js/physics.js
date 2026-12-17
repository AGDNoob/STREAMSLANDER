import * as THREE from 'three';

// Die ganze Welt besteht aus achsenparallelen Boxen (Böden, Wände, Treppen, Säulen, Tore).
export class World {
  constructor() {
    this.boxes = [];
  }

  addBox(x0, y0, z0, x1, y1, z1) {
    const b = {
      min: new THREE.Vector3(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)),
      max: new THREE.Vector3(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)),
      active: true,
    };
    this.boxes.push(b);
    return b;
  }

  // Erste Box, die den Quader (min/max) überlappt
  overlap(min, max) {
    for (const b of this.boxes) {
      if (!b.active) continue;
      if (min.x < b.max.x && max.x > b.min.x && min.y < b.max.y && max.y > b.min.y && min.z < b.max.z && max.z > b.min.z) return b;
    }
    return null;
  }

  pointBlocked(p, pad = 0) {
    for (const b of this.boxes) {
      if (!b.active) continue;
      if (p.x > b.min.x - pad && p.x < b.max.x + pad && p.y > b.min.y - pad && p.y < b.max.y + pad && p.z > b.min.z - pad && p.z < b.max.z + pad) return true;
    }
    return false;
  }

  // Abstand bis zur ersten Box entlang des Strahls (d normalisiert), sonst maxT
  raycast(o, d, maxT = 200) {
    let best = maxT;
    for (const b of this.boxes) {
      if (!b.active) continue;
      const t = rayBox(o, d, b);
      if (t >= 0 && t < best) best = t;
    }
    return best;
  }
}

function rayBox(o, d, b) {
  let tmin = 0, tmax = Infinity;
  for (const a of ['x', 'y', 'z']) {
    if (Math.abs(d[a]) < 1e-9) {
      if (o[a] < b.min[a] || o[a] > b.max[a]) return -1;
    } else {
      let t1 = (b.min[a] - o[a]) / d[a];
      let t2 = (b.max[a] - o[a]) / d[a];
      if (t1 > t2) [t1, t2] = [t2, t1];
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) return -1;
    }
  }
  return tmin;
}

// ------------------------------------------------------------ Spieler-Körper
export const BODY = { half: 0.35, height: 1.8, step: 0.55 };
const _min = new THREE.Vector3(), _max = new THREE.Vector3();

function bodyBox(pos) {
  _min.set(pos.x - BODY.half, pos.y + 0.001, pos.z - BODY.half);
  _max.set(pos.x + BODY.half, pos.y + BODY.height, pos.z + BODY.half);
}

// Bewegt einen Körper horizontal mit Treppensteigen. Gibt nichts zurück, ändert pos.
export function moveHorizontal(world, pos, dx, dz) {
  const dist = Math.hypot(dx, dz);
  const steps = Math.max(1, Math.ceil(dist / 0.2)); // Substeps gegen Durchtunneln
  for (let i = 0; i < steps; i++) {
    moveAxis(world, pos, 'x', dx / steps);
    moveAxis(world, pos, 'z', dz / steps);
  }
}

function moveAxis(world, pos, axis, delta) {
  if (delta === 0) return;
  pos[axis] += delta;
  for (let guard = 0; guard < 4; guard++) {
    bodyBox(pos);
    const b = world.overlap(_min, _max);
    if (!b) return;
    const rise = b.max.y - pos.y;
    if (rise > 0 && rise <= BODY.step) {
      const oldY = pos.y;
      pos.y = b.max.y;
      bodyBox(pos);
      if (!world.overlap(_min, _max)) continue;
      pos.y = oldY;
    }
    pos[axis] = delta > 0 ? b.min[axis] - BODY.half - 1e-4 : b.max[axis] + BODY.half + 1e-4;
  }
}

// Vertikale Bewegung. Gibt { onGround, hitHead } zurück.
export function moveVertical(world, pos, dy) {
  pos.y += dy;
  bodyBox(pos);
  if (dy <= 0) _min.y = pos.y - 0.002; // Bodenkontakt auch bei winzigen Frames erkennen
  const b = world.overlap(_min, _max);
  if (!b) return { onGround: false, hitHead: false };
  if (dy <= 0) {
    pos.y = b.max.y;
    return { onGround: true, hitHead: false };
  }
  pos.y = b.min.y - BODY.height - 1e-4;
  return { onGround: false, hitHead: true };
}
