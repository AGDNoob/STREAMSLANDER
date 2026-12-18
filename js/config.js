// =====================================================================
//  STREAMSLANDER – alles, was du ohne Code-Kenntnisse anpassen willst
// =====================================================================
export const CONFIG = {
  music: {
    // Songs (aus dem Geometry-Dash-Ordner: %LOCALAPPDATA%\\GeometryDash\\<SongID>.mp3).
    // Fehlt eine Datei, spielt das Game Platzhalter-Beeps.
    tracks: {
      dimension:  'assets/audio/dimension.mp3',  // NG 709578 – Black Blizzard
      godcomplex: 'assets/audio/godcomplex.mp3', // NG 723722 – Titan Complex
      accelerate: 'assets/audio/accelerate.mp3', // NG 576177 – SITE
      ele:        'assets/audio/ele.mp3',        // ELE SPONGEBOB (Behörden-Hintergrundmusik)
    },
    // Zeiten im Song in Sekunden (1:29.7 = 89.7).
    // gain: gleicht die Lautheit der Abschnitte an (mit ffmpeg gemessen, Ziel −16 LUFS),
    // damit "leise" in jedem Song gleich leise ist. Wie laut es wo ist, steht in js/level.js.
    sections: {
      // --- Dimension (Black Blizzard), ~115 BPM, Grenzen auf den Takt gelegt ---
      blizzA:     { track: 'dimension', start:  0.25, end: 33.52, loop: true, gain: 0.34 }, // Einstieg (du: 0–33)
      blizzB:     { track: 'dimension', start: 33.52, end: 50.15, loop: true, gain: 0.32 }, // Pre-Drop (du: 34–50)
      blizzFight: { track: 'dimension', start: 50.15, end: 83.41, loop: true, gain: 0.27, bpm: 115.4, beat0: 0.02 }, // Kampf (du: 51–ca. 1:22)
      // --- God Complex (Titan Complex) ---
      // Intro 1:39–2:04 in zwei Hälften (je 12,5 s), damit es beim Näherkommen weitergeht
      titanIntro1: { track: 'godcomplex', start:  99.0, end: 111.5, loop: true, gain: 1.27 },
      titanIntro2: { track: 'godcomplex', start: 111.5, end: 124.0, loop: true, gain: 0.93 },
      titanFight:  { track: 'godcomplex', start: 124.0, end: 149.0, loop: true, gain: 0.29, bpm: 95.2, beat0: 0.29 }, // Kampf 2:04–2:29
      // --- Accelerate (SITE) ---
      loop1:   { track: 'accelerate', start:  89.70, end: 100.90, loop: true,  gain: 0.43 },
      loop2:   { track: 'accelerate', start: 101.00, end: 111.99, loop: true,  gain: 0.44 },
      loop3:   { track: 'accelerate', start: 112.00, end: 123.30, loop: true,  gain: 0.44 },
      boss:    { track: 'accelerate', start: 123.40, end: 199.34, loop: true,  gain: 0.26, bpm: 113.2, beat0: 0.18 }, // = Level-Start, Bossfight
      credits: { track: 'accelerate', start: 199.35, end: 225.99, loop: false, gain: 1.4  }, // End Credits
      // --- ELE SPONGEBOB: blendet ein, solange man in der ELE-Zone steht (ab Sekunde 22 wie auf Kuckuckonline)
      ele:     { track: 'ele', start: 22, end: 279.5, loop: true, gain: 1.15 },
    },
    crossfade: 1.5,
    fightVolume: 0.85, // Lautstärke in Kämpfen (1 = voll)
    eleVolume: 0.4,    // Lautstärke von ELE SPONGEBOB in der Zone
    // bpm/beat0 bei den Kampf-Abschnitten: Takt für die Flashes (mit ffmpeg gemessen)
  },

  player: {
    hp: 100,
    speed: 10,
    jump: 9.4,
    gravity: 28,
    dashSpeed: 32,
    dashTime: 0.15,
    dashCooldown: 0.65,
    mouseSensitivity: 0.0022, // Grundwert; im Titel/Pause-Menü per Regler einstellbar (Faktor)
    defaultSensFactor: 0.5,
  },

  weapons: {
    blaster: { slot: 1, name: 'Blaster',                 damage: 10, rate: 9,   pellets: 1, spread: 0.006, color: 0x4af0ff },
    shotgun: { slot: 2, name: 'Spam-Klick-Shotgun',      damage: 7,  rate: 1.3, pellets: 9, spread: 0.065, color: 0xffd400 },
    rocket:  { slot: 3, name: 'Rage-Quit-Raketenwerfer', damage: 70, rate: 1.1, splash: 45, radius: 4.5, speed: 42, projectile: true, color: 0xff2e63 },
  },

  // Minibosse: Name, Bild, HP, Waffen-Drop, Attacken.
  // Attacken: 'orbs' (Gesichts-Bälle), 'wave' (Bodenwelle → springen), 'beam' (Laser → wegdashen),
  //           'rain' (Bälle regnen auf markierte Stellen), 'spiral' (Ball-Spirale), 'glatze' (Glatzen-Rakete),
  //           'blizzard' (Schneesturm fegt durch den Raum → hinter eine Säule)
  minibosses: [
    {
      name: 'BLACK BLIZZARD by KrmaL', image: 'assets/img/miniboss1_blizzard.webp', size: [13, 7.3], hp: 700, drops: 'shotgun',
      attacks: ['orbs', 'wave', 'blizzard', 'rain'], interval: 1.8,
      intro: 'Extreme Demon · 1m 39s · Kuckuck weint präventiv',
      // HAS LDM: YES – ab 50 % schrumpft er um 33 % und wird wütend
      rage: { at: 0.5, text: 'HAS LDM: YES – 33% weniger Objekte, 100% mehr Wut', scale: 0.67, interval: 1.25, attacks: ['blizzard', 'orbs', 'rain', 'wave', 'spiral'] },
    },
    {
      name: 'TITAN COMPLEX by TCTeam', image: 'assets/img/miniboss2_titan.webp', size: [13, 7.3], hp: 1400, drops: 'rocket',
      attacks: ['orbs', 'wave', 'beam', 'spiral', 'rain', 'glatze'], interval: 1.3, level: 3,
      intro: 'HAS LDM: NO – kein Schild, nur 248,786 Objekte',
      // XL-Modus: ab 60 %, Stufe 4 und immer zwei Attacken auf einmal (combo)
      rage: { at: 0.6, text: 'XL-MODUS – 3m 22s pures Leiden', interval: 1.05, level: 4, combo: true, attacks: ['spiral', 'rain', 'glatze', 'beam', 'orbs', 'wave'] },
    },
  ],

  // Gesichter für die Bälle (aus Kuckuckonline). 'glatze' ist die Glatzen-Rakete.
  balls: ['haarausfall', 'sonne', 'baby', 'skibidi', 'rage', 'zoink', 'glatze'],

  // Poster an den Wänden (assets/img/posters/*.jpg)
  posters: [
    'how-to-plattformer-1', 'arctic-lights', 'battle-48h', 'baumrettung', 'lambo-vault-2', 'kartell-boss',
    'wildschwein', 'baby-lolli', 'skibidi-toilet', 'sonnen-kuckuck', 'demon-grind', 'haarvorfall',
  ],

  boss: {
    name: 'SITE',
    creator: 'COB3',
    image: 'assets/img/boss_site.webp',
    hp: 2600,
    vulnerableTime: 7,   // Sekunden ohne Schild, nachdem alle LDM-Pylonen kaputt sind
    pylonHp: 70,
    phaseTexts: {
      2: 'PHASE 2 – Level Version 13',
      3: 'PHASE 3 – EXTREME DEMON MODUS',
    },
  },

  // Heil-Items: tauchen in Kämpfen regelmäßig auf, heilen aber nur ein bisschen
  heals: {
    every: { mini: 7, boss: 8 },   // alle x Sekunden ein neues Item in der Arena
    max: 4,                         // höchstens so viele liegen gleichzeitig rum
    items: [
      { id: 'monster', hp: 14, text: '+14 HP · Monster White (Vorrat: kritisch)' },
      { id: 'marbles', hp: 9, text: '+9 HP · Marbles (gleich.)' },
      { id: 'lolli', hp: 9, text: '+9 HP · Baby-Lolli' },
    ],
  },

  // Eilmeldungen-Ticker oben (läuft, solange kein Kampf ist). Aus der Kuckuckonline-Behörde.
  ticker: [
    'Acer-Stuhl beantragt erneut Zeugenschutzprogramm',
    'Chat hat ELE SPONGEBOB zum 9. Mal angemacht',
    'Jughead meldet weitere Wegwehung (Vorfall Nr. 18)',
    'Wildschwein noch immer flüchtig – letzte Sichtung A3 Richtung Köln',
    'Marbles-Hungersnot dauert an – Tag 412',
    'KrmaL veröffentlicht neues Level – Kuckuck weint präventiv',
    'Monster-White-Vorrat: 3 Dosen · kritischer Stand',
    'FAHNDUNG: Steve gilt als vermisst – zuletzt gesehen mit 732 Demons',
    'TUNG TUNG TUNG SAHUR in Mailand gesichtet – er kommt mit dem Holz',
    'Black Blizzard im Auto-Mode überlebt 4 Minuten ohne Spieler – Stuhl gefeiert',
    'Bambiland-Eröffnung verschoben auf "niemals"',
    'Lambo-Vault hat 1 neues Fahrzeug – Quelle: unklar',
    'BAFT-COIN-Kurs gefallen um 47% – Vault-Investoren in Sorge',
    'SananenBaft beleidigt weiterhin alle ohne Pause',
    'Aeternus-Verifizierung bleibt biologisch unmöglich',
    'Chat hat in der Zwischenzeit ELE SPONGEBOB ein weiteres Mal angemacht',
  ],
};
