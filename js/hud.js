const $ = id => document.getElementById(id);
const timers = {};

function flashClass(id, cls, ms) {
  const el = $(id);
  el.classList.add(cls);
  clearTimeout(timers[id + cls]);
  timers[id + cls] = setTimeout(() => el.classList.remove(cls), ms);
}

export const hud = {
  show(id) { $(id).classList.remove('hidden'); },
  hide(id) { $(id).classList.add('hidden'); },

  hp(v, max) { $('hpfill').style.width = `${Math.max(0, (100 * v) / max)}%`; },

  dash(ready) { $('dash').classList.toggle('cooldown', !ready); },

  weapons(list, current) {
    $('weapons').innerHTML = list
      .map(w => `<span class="${w.id === current ? 'active' : ''}">[${w.slot}] ${w.name}</span>`)
      .join('');
  },

  bossBar(name, frac, label) {
    if (name == null) { this.hide('bossbar'); return; }
    this.show('bossbar');
    $('bossname').textContent = name;
    $('bossfill').style.width = `${frac * 100}%`;
    $('bosstext').textContent = label;
  },

  attempts(text) { $('attempts').textContent = text || ''; },

  message(text, ms = 2500) {
    $('message').textContent = text;
    flashClass('message', 'show', ms);
  },

  big(main, sub = '', ms = 2000) {
    $('bigmain').textContent = main;
    $('bigsub').textContent = sub;
    flashClass('bigtext', 'show', ms);
  },

  damage() { flashClass('damage', 'show', 60); },

  hitmarker(shield) {
    $('hitmarker').classList.toggle('shield', !!shield);
    flashClass('hitmarker', 'show', 70);
  },

  // Eilmeldungen-Laufband oben
  ticker(lines) {
    const text = lines.map(l => `+++ EILMELDUNG +++ ${l}`).join('          ');
    $('tickertext').textContent = text;
    $('tickertext').style.animationDuration = `${Math.round(text.length * 0.13)}s`;
  },
  tickerVisible(on) { $('ticker').classList.toggle('hidden', !on); },

  debug(lines) { $('debug').textContent = lines.join('\n'); },
};
