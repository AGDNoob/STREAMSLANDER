import * as THREE from 'three';
import { textTexture } from './util.js';

// Requisiten für die Running Gags. Alles aus Boxen, keine Modelle nötig.

const box = (w, h, d, mat, x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  return m;
};

// Der Acer-Stuhl. Sitzfläche zeigt nach +z.
let chairTex = null;
export function makeChair() {
  chairTex ||= textTexture('ACER', { w: 256, h: 128, bg: '#15151a', fg: '#ff2e63', font: 'bold 80px Impact, sans-serif' });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1b1b22, roughness: 0.6 });
  const red = new THREE.MeshStandardMaterial({ color: 0xff2e63, roughness: 0.5 });
  const g = new THREE.Group();
  const spin = new THREE.Group(); // dreht sich, wenn man draufschießt
  g.add(spin);
  g.add(box(1.3, 0.08, 0.14, dark, 0, 0.07, 0), box(0.14, 0.08, 1.3, dark, 0, 0.07, 0));
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.55, 8), dark);
  pole.position.y = 0.38;
  g.add(pole);
  spin.add(box(0.95, 0.16, 0.9, dark, 0, 0.72, 0));
  spin.add(box(0.95, 0.04, 0.9, red, 0, 0.81, 0));
  const back = box(0.9, 1.15, 0.14, dark, 0, 1.4, -0.42);
  spin.add(back);
  const logo = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.35), new THREE.MeshBasicMaterial({ map: chairTex }));
  logo.position.set(0, 1.55, -0.34);
  spin.add(logo);
  spin.add(box(0.1, 0.08, 0.6, red, -0.5, 1.05, 0), box(0.1, 0.08, 0.6, red, 0.5, 1.05, 0));
  spin.add(box(0.06, 0.25, 0.06, dark, -0.5, 0.92, 0), box(0.06, 0.25, 0.06, dark, 0.5, 0.92, 0));
  g.userData.spin = spin;
  return g;
}

// Monster White. Höhe 0.75, steht auf y = 0.
let canTex = null;
export function canTexture() {
  if (canTex) return canTex;
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#f4f4f4';
  x.fillRect(0, 0, 256, 128);
  x.strokeStyle = '#9aa0a6';
  x.lineWidth = 9;
  for (let i = 0; i < 3; i++) {
    x.beginPath();
    x.moveTo(40 + i * 22, 18);
    x.quadraticCurveTo(30 + i * 22, 70, 46 + i * 22, 112);
    x.stroke();
  }
  x.fillStyle = '#111';
  x.font = 'bold 30px Impact, sans-serif';
  x.fillText('MONSTER', 120, 58);
  x.fillStyle = '#7a8088';
  x.fillText('WHITE', 130, 94);
  canTex = new THREE.CanvasTexture(c);
  canTex.colorSpace = THREE.SRGBColorSpace;
  return canTex;
}

export function makeCan(scale = 1) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.75, 20), new THREE.MeshBasicMaterial({ map: canTexture() }));
  body.position.y = 0.375;
  const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.25, 0.06, 20), new THREE.MeshBasicMaterial({ color: 0xc8ccd0 }));
  lid.position.y = 0.78;
  g.add(body, lid);
  g.scale.setScalar(scale);
  return g;
}

// Eine Tür, die nie aufgeht. Vorderseite zeigt nach +z.
export function makeDoor(label) {
  const wood = new THREE.MeshStandardMaterial({ color: 0x5a3a1e, roughness: 0.9 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2e1d0e, roughness: 0.9 });
  const g = new THREE.Group();
  g.add(box(0.2, 2.6, 0.2, dark, -0.95, 1.3, 0), box(0.2, 2.6, 0.2, dark, 0.95, 1.3, 0), box(2.1, 0.2, 0.2, dark, 0, 2.6, 0));
  g.add(box(1.7, 2.5, 0.08, wood, 0, 1.25, -0.02));
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffd400 }));
  knob.position.set(0.6, 1.2, 0.06);
  g.add(knob);
  const tex = textTexture(label, { w: 512, h: 160, bg: '#f4e6c8', border: '#2e1d0e', fg: '#2e1d0e', font: 'bold 64px "Trebuchet MS", sans-serif' });
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.44), new THREE.MeshBasicMaterial({ map: tex }));
  plate.position.set(0, 1.9, 0.04);
  g.add(plate);
  return g;
}

// Das Holz (Tung Tung Tung Sahur kommt damit)
export function makeLog() {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 1.9, 10), new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 1 }));
  m.position.y = 0.9;
  m.rotation.z = 0.35;
  const g = new THREE.Group();
  g.add(m);
  return g;
}
