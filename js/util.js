import * as THREE from 'three';

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const rand = (a, b) => a + Math.random() * (b - a);
export const smooth = t => t * t * (3 - 2 * t);

// Text auf eine Textur malen (für Schilder, Platzhalter-PNGs, Labels)
export function textTexture(lines, opts = {}) {
  const { w = 512, h = 256, bg = '#000', fg = '#fff', font = 'bold 44px Impact, sans-serif', border = null } = opts;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (bg) {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
  }
  if (border) {
    g.strokeStyle = border;
    g.lineWidth = 12;
    g.strokeRect(6, 6, w - 12, h - 12);
  }
  g.fillStyle = fg;
  g.font = font;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const arr = Array.isArray(lines) ? lines : [lines];
  const lh = h / (arr.length + 1);
  arr.forEach((l, i) => g.fillText(l, w / 2, lh * (i + 1), w - 40));
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Strahl (d normalisiert) gegen Kugel. Gibt Abstand t oder -1 zurück.
export function raySphere(o, d, c, r) {
  const ox = o.x - c.x, oy = o.y - c.y, oz = o.z - c.z;
  const b = ox * d.x + oy * d.y + oz * d.z;
  const cc = ox * ox + oy * oy + oz * oz - r * r;
  const h = b * b - cc;
  if (h < 0) return -1;
  const s = Math.sqrt(h);
  if (-b - s > 0) return -b - s;
  if (-b + s > 0) return 0;
  return -1;
}

// Abstand Punkt p zur Strecke a-b
const _ab = new THREE.Vector3(), _ap = new THREE.Vector3();
export function distToSegment(p, a, b) {
  _ab.subVectors(b, a);
  _ap.subVectors(p, a);
  const t = clamp(_ap.dot(_ab) / _ab.lengthSq(), 0, 1);
  return _ap.sub(_ab.multiplyScalar(t)).length();
}
