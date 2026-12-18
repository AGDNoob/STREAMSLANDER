import * as THREE from 'three';
import { CONFIG } from './config.js';
import { MusicDirector } from './audio.js';
import { buildLevel, ROOMS, roomAt, roomVolume } from './level.js';
import { Combat } from './combat.js';
import { Player } from './player.js';
import { Miniboss, Boss } from './enemies.js';
import { hud } from './hud.js';
import { fx } from './fx.js';
import { Atmosphere } from './atmosphere.js';
import { textTexture } from './util.js';

// ------------------------------------------------------------ Setup
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
document.getElementById('game').appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.05, 1500);
scene.add(camera);

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

const music = new MusicDirector(CONFIG.music);
fx.music = music;
music.load().then(updateMusicStatus);
updateMusicStatus();

const level = buildLevel(scene);
const combat = new Combat(scene, level.world);
combat.props = level.props;
const atmo = new Atmosphere(scene, ROOMS, level.stars);
const player = new Player(camera, combat);
combat.player = player;

const boss = new Boss(scene, combat, ROOMS.boss);
combat.enemies.push(boss);

const arenas = [
  { key: 'arena1', cfg: CONFIG.minibosses[0], done: false, enemy: null },
  { key: 'arena2', cfg: CONFIG.minibosses[1], done: false, enemy: null },
];

let state = 'title'; // title | play | paused | dead | credits
let fight = null;     // null | { type: 'mini', arena } | { type: 'boss' }
let attempts = 1;
let deadTimer = 0;
let debug = false;
let wasLocked = false;
let currentRoom = 'start';
let incident = 19; // Jughead-Wegwehungen (Vorfall Nr. 18 steht schon im Ticker)
let won = false;     // SITE besiegt → Wegpunkt zum Beenden
let healCd = 3;     // nächstes Heil-Item im Kampf

// ------------------------------------------------------------ Input
const input = { keys: new Set(), pressed: new Set(), mouseDown: false, dx: 0, dy: 0, wheel: 0 };

addEventListener('keydown', e => {
  if (['Space', 'Tab', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
  if (!input.keys.has(e.code)) input.pressed.add(e.code);
  input.keys.add(e.code);
});
addEventListener('keyup', e => input.keys.delete(e.code));
addEventListener('blur', () => { input.keys.clear(); input.mouseDown = false; });
// Maus. Chrome unter Windows schickt manchmal riesige Fake-Sprünge (→ plötzliche 180°-Drehung).
// Die werden verworfen, ebenso die ersten Events direkt nach dem Einfangen der Maus.
let lockedAt = 0;
let lastMove = 0;
addEventListener('mousemove', e => {
  if (!document.pointerLockElement) return;
  if (performance.now() - lockedAt < 120) return;
  const dx = e.movementX, dy = e.movementY;
  const mag = Math.max(Math.abs(dx), Math.abs(dy));
  if (mag > 600 || (mag > 200 && mag > lastMove * 6 + 40)) { lastMove = 0; return; }
  lastMove = mag;
  input.dx += dx;
  input.dy += dy;
});

// Maus-Empfindlichkeit (Regler im Titel- und Pause-Menü, wird gespeichert)
const settings = { sens: parseFloat(localStorage.getItem('streamslander.sens')) || CONFIG.player.defaultSensFactor };
function applySens(v) {
  settings.sens = Math.min(2, Math.max(0.05, v));
  player.sensFactor = settings.sens;
  localStorage.setItem('streamslander.sens', settings.sens);
  for (const el of document.querySelectorAll('.sens')) el.value = settings.sens;
  for (const el of document.querySelectorAll('.sensval')) el.textContent = settings.sens.toFixed(2);
}
for (const el of document.querySelectorAll('.settings')) {
  el.addEventListener('click', e => e.stopPropagation());
  el.addEventListener('mousedown', e => e.stopPropagation());
}
for (const el of document.querySelectorAll('.sens')) el.addEventListener('input', () => applySens(parseFloat(el.value)));
applySens(settings.sens);
addEventListener('mousedown', e => { if (e.button === 0 && document.pointerLockElement) input.mouseDown = true; });
addEventListener('mouseup', e => { if (e.button === 0) input.mouseDown = false; });
addEventListener('wheel', e => { if (document.pointerLockElement) input.wheel += Math.sign(e.deltaY); });

function lockPointer() {
  try {
    // unadjustedMovement = rohe Mausdaten ohne Windows-Beschleunigung (falls der Browser das kann)
    const p = renderer.domElement.requestPointerLock({ unadjustedMovement: true });
    if (p && p.catch) p.catch(() => {
      // Browser kann keine rohen Mausdaten → normal einfangen
      try { const q = renderer.domElement.requestPointerLock(); if (q && q.catch) q.catch(() => {}); } catch (e) { /* egal */ }
    });
  } catch (e) { /* z. B. in eingebetteten Vorschauen nicht erlaubt */ }
}

document.addEventListener('pointerlockchange', () => {
  const locked = !!document.pointerLockElement;
  if (locked) { lockedAt = performance.now(); lastMove = 0; }
  if (!locked && wasLocked && (state === 'play' || state === 'dead')) pause();
  wasLocked = locked;
});

document.getElementById('title').addEventListener('click', startGame);
document.getElementById('pause').addEventListener('click', resume);
document.getElementById('credits').addEventListener('click', () => location.reload());
addEventListener('keydown', e => {
  if (e.code === 'Enter' && state === 'title') startGame();
  else if (e.code === 'Enter' && state === 'paused') resume();
});

function updateMusicStatus() {
  const txt = {
    loading: 'Musik lädt...',
    ready: '♪ Musik geladen',
    placeholder: '♪ Ein Song in assets/audio fehlt – Platzhalter-Beeps aktiv',
    error: 'Kein Audio verfügbar',
  }[music.status];
  document.getElementById('musicstatus').textContent = txt;
}

// ------------------------------------------------------------ Zustände
function startGame() {
  if (state !== 'title') return;
  music.resume();
  lockPointer();
  hud.hide('title');
  hud.show('hud');
  state = 'play';
  hud.message('Folge dem Gang. Hör auf die Musik. (ESC = Maus-Empfindlichkeit)', 4000);
  hud.ticker(CONFIG.ticker);
}

function pause() {
  state = 'paused';
  input.mouseDown = false;
  music.suspend();
  hud.show('pause');
}

function resume() {
  if (state !== 'paused') return;
  hud.hide('pause');
  music.resume();
  lockPointer();
  state = deadTimer > 0 ? 'dead' : 'play';
}

function startMiniFight(arena) {
  fight = { type: 'mini', arena };
  healCd = 3;
  level.lock(arena.key);
  arena.enemy = new Miniboss(scene, combat, arena.cfg, ROOMS[arena.key]);
  arena.enemy.onDeath = () => winMiniFight(arena);
  combat.enemies.push(arena.enemy);
  hud.big('MINIBOSS', arena.cfg.name, 2200);
  if (arena.cfg.intro) setTimeout(() => { if (fight && fight.arena === arena) hud.message(arena.cfg.intro, 3000); }, 2300);
  // Sobald man den Raum betritt, setzt der Beat ein
  music.setVolume(CONFIG.music.fightVolume, 0.1);
  music.play(ROOMS[arena.key].fightMusic, { fade: 0.08, restart: true });
  fx.flash('#fff', 0.35, 300);
  fx.shake(0.5);
  fx.sfx('phase');
}

function winMiniFight(arena) {
  arena.done = true;
  combat.clear();
  combat.enemies = combat.enemies.filter(e => e !== arena.enemy);
  level.unlock(arena.key);
  fight = null;
  hud.bossBar(null);
  const w = CONFIG.weapons[arena.cfg.drops];
  const r = ROOMS[arena.key];
  if (w) combat.spawnPickup('weapon', new THREE.Vector3(r.drop[0], r.y + r.drop[2], r.drop[1]), { weapon: arena.cfg.drops, color: w.color });
  hud.message(`${arena.cfg.name} besiegt! Waffe einsammeln.`, 3000);
  fx.flash('#fff', 0.6, 600);
  fx.shake(1);
  fx.sfx('boom');
}

function startBossFight(short = false) {
  fight = { type: 'boss' };
  healCd = 3;
  level.lock('boss');
  boss.activate(short);
  music.setVolume(CONFIG.music.fightVolume, 0.1);
  music.play('boss', { fade: 0.05, restart: true });
  hud.attempts(`Attempt ${attempts}`);
}

boss.onDefeated = () => {
  music.play('credits', { fade: 0.4 });
  hud.bossBar(null);
  fight = null;
  won = true;
  level.unlock('boss');
  waypoint.spawn();
  setTimeout(() => hud.big('GG', 'Lauf zum Wegpunkt, um das Spiel zu beenden', 4000), 1600);
};

// ------------------------------------------------------------ End-Wegpunkt
const waypoint = (() => {
  const r = ROOMS.boss;
  const pos = new THREE.Vector3((r.x0 + r.x1) / 2, r.y, (r.z0 + r.z1) / 2);
  const g = new THREE.Group();
  g.position.copy(pos);
  g.visible = false;
  scene.add(g);
  const add = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false };
  const beamGeo = new THREE.CylinderGeometry(1.4, 1.4, 1, 24, 1, true);
  beamGeo.translate(0, 0.5, 0);
  const beam = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: 0xffd400, opacity: 0.45, side: THREE.DoubleSide, ...add }));
  const core = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, opacity: 0.8, side: THREE.DoubleSide, ...add }));
  core.scale.set(0.3, 1, 0.3);
  const ring = new THREE.Mesh(new THREE.RingGeometry(2.1, 2.7, 40), new THREE.MeshBasicMaterial({ color: 0xffd400, opacity: 0.9, side: THREE.DoubleSide, ...add }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.05;
  const label = new THREE.Sprite(new THREE.SpriteMaterial({
    map: textTexture(['ENDE', 'hier rein'], { w: 512, h: 256, bg: null, fg: '#ffd400', font: 'bold 90px Impact, sans-serif' }),
    transparent: true, depthWrite: false, fog: false,
  }));
  label.scale.set(5, 2.5, 1);
  label.position.y = 5;
  g.add(beam, core, ring, label);
  const el = document.getElementById('waypoint');
  const dist = document.getElementById('wpdist');
  const v = new THREE.Vector3();
  let t = 0, active = false;
  return {
    pos,
    get active() { return active; },
    spawn() { active = true; g.visible = true; t = 0; },
    update(dt) {
      if (!active) return;
      t += dt;
      const grow = Math.min(1, t / 1.2);
      beam.scale.set(1 + Math.sin(t * 6) * 0.08, 140 * grow, 1 + Math.sin(t * 6) * 0.08);
      core.scale.y = 140 * grow;
      ring.rotation.z += dt * 1.5;
      ring.scale.setScalar(1 + Math.sin(t * 4) * 0.12);
      label.position.y = 5 + Math.sin(t * 2) * 0.3;
      // Marker am Bildschirm (klebt am Rand, wenn der Wegpunkt nicht im Bild ist)
      v.copy(pos).setY(pos.y + 2).project(camera);
      const behind = v.z > 1;
      let x = v.x, y = v.y;
      if (behind) { x = -x; y = -y; }
      const m = Math.max(Math.abs(x), Math.abs(y));
      if (behind || m > 0.92) { x = (x / m) * 0.92; y = (y / m) * 0.92; }
      el.classList.remove('hidden');
      el.style.left = `${(x * 0.5 + 0.5) * innerWidth}px`;
      el.style.top = `${(-y * 0.5 + 0.5) * innerHeight}px`;
      const d = Math.hypot(player.pos.x - pos.x, player.pos.z - pos.z);
      dist.textContent = `ENDE · ${Math.round(d)} m`;
      if (d < 2.4 && Math.abs(player.pos.y - pos.y) < 3) endGame();
    },
    hideMarker() { el.classList.add('hidden'); },
  };
})();

function endGame() {
  if (state !== 'play') return;
  waypoint.hideMarker();
  const S = CONFIG.music.sections;
  // Outro neu starten, falls es beim Hinlaufen schon zu weit gelaufen ist
  if (!music.current || music.current.name !== 'credits' || music.position() > S.credits.start + 6) music.play('credits', { fade: 0.6, restart: true });
  fx.flash('#ffd400', 0.6, 900);
  fx.sfx('pickup');
  showCredits();
}

function showCredits() {
  state = 'credits';
  document.exitPointerLock?.();
  hud.hide('hud');
  const S = CONFIG.music.sections;
  const dur = S.credits.end - S.credits.start;
  const roll = document.getElementById('creditsroll');
  roll.innerHTML = `
    <div class="head">GG</div>
    <img src="${CONFIG.boss.image}" alt="">
    <div>${CONFIG.boss.name} by ${CONFIG.boss.creator} – besiegt</div>
    <div>Attempts: ${attempts}</div>
    <div class="head">Musik</div><div>Dimension – Hyperdemented</div><div>God Complex RMX – DJ-Nate</div><div>Accelerate – Acid-Notation</div>
    <div class="head">Texturen</div><div>Kuckuckonline KI-Abteilung</div>
    <div class="head">Acer-Stuhl</div><div>als er selbst</div>
    <div class="head">Steve</div><div>weiterhin vermisst</div>
    <div class="head">Jughead</div><div>${incident - 19} mal weggeweht</div>
    <div class="head">Marbles</div><div>gleich.</div>
    <div class="head">Minibosse</div>${CONFIG.minibosses.map(m => `<div>${m.name}</div>`).join('')}
    <div class="head">Game</div><div>du &amp; Claude</div>
    <div class="head">Qualitätssicherung</div><div>gab es nicht</div>
    <div class="head">Danke fürs Leiden.</div>
    <div style="margin-top:40px;color:#888">Klick = zurück zum Titel</div>`;
  roll.style.animation = `roll ${dur}s linear forwards`;
  hud.show('credits');
  setTimeout(() => { if (state === 'credits') location.reload(); }, (dur + 1) * 1000);
}

function onPlayerDeath() {
  state = 'dead';
  deadTimer = 2;
  input.mouseDown = false;
  if (fight && fight.type === 'boss') {
    hud.big(`${Math.floor(boss.progress() * 100)}%`, `Attempt ${attempts}`, 1900);
    music.stop(0.12);
    attempts++;
  } else {
    hud.big('WEGGEWEHT', `Vorfall Nr. ${incident++} · Jughead wurde informiert`, 1900);
    music.stop(0.12);
  }
  fx.flash('#ff0030', 0.5, 900);
  fx.shake(1);
}

function respawn() {
  combat.clear();
  state = 'play';
  if (fight && fight.type === 'mini') {
    const a = fight.arena;
    a.enemy.dispose();
    combat.enemies = combat.enemies.filter(e => e !== a.enemy);
    respawnAt(a.key);
    startMiniFight(a);
  } else if (fight && fight.type === 'boss') {
    boss.reset();
    respawnAt('boss');
    startBossFight(true);
  } else {
    player.respawn(new THREE.Vector3(0, 0, 4), 0);
  }
}

// Flashes im Takt der Kampfmusik: jeder Beat leuchtet der Rand kurz, jeder 4. stärker
let lastBeat = null;
const PULSE_COLOR = { blizzFight: '#9fe8ff', titanFight: '#b04dff', boss: '#ff2e63' };
function beatPulse() {
  const b = fight ? music.beat() : null;
  if (b == null) { lastBeat = null; return; }
  if (b !== lastBeat) {
    if (lastBeat != null) {
      const color = PULSE_COLOR[music.current.name] || '#ff2e63';
      if (b % 4 === 0) { fx.pulse(color, 0.55, 380); if (b % 16 === 0) fx.flash(color, 0.1, 220); }
      else fx.pulse(color, 0.25, 220);
    }
    lastBeat = b;
  }
}

// Heil-Items: im Kampf regelmäßig ein kleines Item irgendwo in der Arena
const down = new THREE.Vector3(0, -1, 0);
function spawnHeals(dt) {
  if (!fight) return;
  healCd -= dt;
  if (healCd > 0) return;
  const H = CONFIG.heals;
  healCd = fight.type === 'boss' ? H.every.boss : H.every.mini;
  const r = ROOMS[fight.type === 'boss' ? 'boss' : fight.arena.key];
  const inRoom = combat.pickups.filter(k => k.kind === 'health' && k.mesh.position.x > r.x0 && k.mesh.position.x < r.x1 && k.mesh.position.z > r.z0 && k.mesh.position.z < r.z1);
  if (inRoom.length >= H.max) return;
  for (let tries = 0; tries < 12; tries++) {
    const x = r.x0 + 3 + Math.random() * (r.x1 - r.x0 - 6);
    const z = r.z0 + 3 + Math.random() * (r.z1 - r.z0 - 6);
    const floor = r.y + 20 - level.world.raycast(new THREE.Vector3(x, r.y + 20, z), down, 40);
    if (floor > r.y + 1.5) continue; // nicht auf Säulen
    if (Math.hypot(player.pos.x - x, player.pos.z - z) < 4) continue;
    const item = H.items[Math.floor(Math.random() * H.items.length)];
    combat.spawnPickup('health', new THREE.Vector3(x, floor, z), { item });
    return;
  }
}

// Gags beim Vorbeilaufen (Marbles-Tür, ELE SPONGEBOB)
function checkTriggers() {
  for (const t of level.triggers) {
    const inside = Math.hypot(player.pos.x - t.x, player.pos.z - t.z) < t.r;
    if (inside && !t.inside) {
      hud.message(t.say[t.i++ % t.say.length], 2600);
      if (t.ele) { music.wobble(); music.ele(true); }
    } else if (!inside && t.inside && t.ele) {
      music.ele(false);
    }
    t.inside = inside;
  }
}

// ------------------------------------------------------------ Update
function respawnAt(key) {
  const r = ROOMS[key];
  player.respawn(new THREE.Vector3(r.entry.x, r.y, r.entry.z), r.entry.yaw);
}

// Steht der Spieler richtig in einem Raum (nicht nur in der Tür)?
function insideRoom(key, margin = 2.5) {
  const r = ROOMS[key], p = player.pos;
  return p.x > r.x0 + margin && p.x < r.x1 - margin && p.z > r.z0 + margin && p.z < r.z1 - margin && p.y > r.y - 1;
}

function update(dt) {
  if (input.pressed.has('KeyI')) { debug = !debug; debug ? hud.show('debug') : hud.hide('debug'); }
  if (input.pressed.has('Escape') && state === 'play' && !document.pointerLockElement) pause();

  if (state === 'dead') {
    deadTimer -= dt;
    combat.update(dt);
    boss.update(dt, player);
    atmo.update(dt, { cam: camera, pos: player.pos, fight, arenas, boss, music });
    if (deadTimer <= 0) respawn();
    return;
  }
  if (state !== 'play') return;

  player.update(dt, input, level.world);
  const here = roomAt(player.pos.x, player.pos.z);
  if (here) currentRoom = here;

  // Kämpfe starten, sobald man die Arena betritt
  if (!fight) {
    for (const a of arenas) {
      if (!a.done && insideRoom(a.key)) startMiniFight(a);
    }
    if (boss.state === 'idle' && insideRoom('boss')) startBossFight();
  }

  if (fight && fight.type === 'mini') fight.arena.enemy.update(dt, player);
  boss.update(dt, player);
  combat.update(dt);
  for (const p of level.props) p.update(dt, hud);
  checkTriggers();
  spawnHeals(dt);
  hud.tickerVisible(!fight && !won);
  beatPulse();
  atmo.update(dt, { cam: camera, pos: player.pos, fight, arenas, boss, music });
  waypoint.update(dt);

  // Musik: jeder Song wird lauter, je näher man kommt. In Kämpfen läuft die Kampfmusik.
  if (!fight && !won) {
    const room = ROOMS[currentRoom];
    const arena = arenas.find(a => a.key === currentRoom);
    let sec = room.music, vol = roomVolume(room, player.pos);
    if (arena && arena.done && room.doneMusic) { sec = room.doneMusic; vol = room.doneVol; }
    if (sec !== 'boss') {
      music.play(sec);
      music.setVolume(vol);
    }
  }

  // Lebensbalken oben
  if (fight && fight.type === 'mini') {
    const e = fight.arena.enemy;
    hud.bossBar(e.cfg.name, Math.max(0, e.hp) / e.maxHp, `${Math.ceil(Math.max(0, e.hp))} / ${e.maxHp}`);
  } else if (fight && fight.type === 'boss' && boss.state !== 'dead') {
    const pct = Math.floor(boss.progress() * 100);
    const status = boss.vulnerable ? 'LDM AN – VERWUNDBAR' : 'GESCHÜTZT';
    hud.bossBar(`${CONFIG.boss.name} by ${CONFIG.boss.creator}`, boss.progress(), `NORMAL MODE ${pct}%  ·  ${status}`);
  }

  if (!player.alive) onPlayerDeath();

  // Debug-Tasten (nur mit Overlay [I])
  if (debug) {
    if (input.pressed.has('KeyB') && !fight) {
      for (const a of arenas) a.done = true;
      for (const id of ['shotgun', 'rocket']) if (!player.owned.includes(id)) player.owned.push(id);
      player.updateWeaponHud();
      player.respawn(new THREE.Vector3(40, 4, -421), 0);
    }
    if (input.pressed.has('KeyN') && fight) {
      if (fight.type === 'mini') fight.arena.enemy.hit(9999, fight.arena.enemy.pos);
      else if (boss.shielded) for (const p of boss.pylons.filter(q => q.alive)) p.hit(999, p.center);
      else boss.hit(boss.maxHp * 0.2, boss.pos);
    }
    hud.debug([
      `state: ${state} · fight: ${fight ? fight.type : '–'}`,
      `pos: ${player.pos.x.toFixed(1)} ${player.pos.y.toFixed(1)} ${player.pos.z.toFixed(1)} · hp ${Math.ceil(player.hp)}`,
      `musik: ${music.status} · ${music.current ? music.current.name : '–'} @ ${fmt(music.position())}`,
      `boss: ${boss.state} · phase ${boss.phase} · hp ${Math.ceil(boss.hp)} · ${boss.shielded ? 'schild' : 'offen'}`,
      `hazards: orbs ${combat.orbs.length} · waves ${combat.waves.length} · beams ${combat.beams.length}`,
      '[B] zum Boss  [N] Gegner schwächen',
    ]);
  }
}

function fmt(s) {
  if (s == null) return '–';
  const m = Math.floor(s / 60);
  return `${m}:${(s - m * 60).toFixed(2).padStart(5, '0')}`;
}

// ------------------------------------------------------------ Loop
let last = performance.now();
function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  if (state === 'title') boss.update(dt, player);
  else update(dt);
  input.pressed.clear();
  input.dx = input.dy = input.wheel = 0;
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Für Tests in der Konsole
window.__game = { player, boss, combat, arenas, music, level, atmo, waypoint, camera, get state() { return state; }, get fight() { return fight; } };
