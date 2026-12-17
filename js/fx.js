// Juice: Screenshake, Bildschirm-Flashes und Soundeffekte – von überall aufrufbar.
const flashEl = () => document.getElementById('flash');
let flashTimer = null;

export const fx = {
  music: null,
  shakeAmt: 0,

  sfx(kind) { if (this.music) this.music.sfx(kind); },

  // 0.1 = kaum spürbar, 1 = heftig
  shake(amount) { this.shakeAmt = Math.min(1.2, Math.max(this.shakeAmt, amount)); },

  flash(color = '#fff', strength = 0.35, ms = 120) {
    const el = flashEl();
    if (!el) return;
    el.style.transition = 'none';
    el.style.background = color;
    el.style.opacity = strength;
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => {
      el.style.transition = `opacity ${ms}ms ease-out`;
      el.style.opacity = 0;
    }, 16);
  },

  // Pulsierender Rand im Takt der Musik (blendet nicht, nur die Ränder leuchten)
  pulse(color = '#ff2e63', strength = 0.25, ms = 260) {
    const el = document.getElementById('pulse');
    if (!el) return;
    el.style.transition = 'none';
    el.style.boxShadow = `inset 0 0 160px 30px ${color}`;
    el.style.opacity = strength;
    requestAnimationFrame(() => {
      el.style.transition = `opacity ${ms}ms ease-out`;
      el.style.opacity = 0;
    });
  },

  // Kamera-Versatz für diesen Frame (wird vom Spieler auf die Kamera gerechnet)
  step(dt) {
    this.shakeAmt *= Math.exp(-dt * 9);
    if (this.shakeAmt < 0.002) this.shakeAmt = 0;
    const a = this.shakeAmt;
    return {
      x: (Math.random() - 0.5) * a * 0.12,
      y: (Math.random() - 0.5) * a * 0.12,
      roll: (Math.random() - 0.5) * a * 0.03,
    };
  },
};
