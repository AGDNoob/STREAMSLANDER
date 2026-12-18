# STREAMSLANDER

Ein Meme-Game. Qualität: nein. Fun: ja. 3D-Ego-Shooter, läuft komplett im Browser (Three.js), passt also auf GitHub Pages.

## Ablauf

Lange Gänge mit Kurven und Treppen, damit sich die Musik aufbauen kann (ca. 15–20 Sekunden Laufweg pro Gegner):

Start → Gang A → Gang B (Treppe hoch) → **Arena 1: BLACK BLIZZARD by KrmaL** (droppt die Shotgun oben auf der Plattform) → Gang C (Treppe runter) → Gang D → **Arena 2: TITAN COMPLEX by TCTeam** (droppt den Raketenwerfer) → Gänge E, F, G (zwei Treppen hoch) → **SITE by COB3** → Wegpunkt → Credits.

Nach SITE ist das Spiel nicht sofort vorbei: In der Raummitte erscheint ein goldener **Wegpunkt** (Lichtsäule + Marker am Bildschirmrand). Erst wenn du reinläufst, starten die Credits.

Die Wände sind hoch genug, dass man nirgends in den letzten Raum schauen kann. SITE ist unsichtbar, bis man den Raum betritt; dann kommt er von oben runter. Nirgends steht, dass er der Endboss ist.

### Musik

Alles ist leise und wird stufenlos lauter, je weiter du im Gang kommst. Beim Betreten einer Arena setzt der Kampfteil ein. Die Lautheit der Abschnitte ist ausgeglichen (mit ffmpeg gemessen, `gain` in `js/config.js`).

| Wo | Song | Abschnitt |
|---|---|---|
| Start + Gang A | Dimension | 0:00–0:33.5, sehr leise → leise |
| Gang B (Treppe hoch) | Dimension | 0:33.5–0:50.1 (Pre-Drop), noch leiser |
| Kampf Black Blizzard | Dimension | 0:50.1–1:23.4 |
| Gang C | God Complex | 1:39–1:51.5 |
| Gang D | God Complex | 1:51.5–2:04 |
| Kampf Titan Complex | God Complex | 2:04–2:29 |
| Gang E | Accelerate | Loop 1 |
| Gang F | Accelerate | Loop 2 |
| Gang G | Accelerate | Loop 3 |
| SITE | Accelerate | ab Level-Start 2:03.4 |
| Credits | Accelerate | 3:19.35–3:45.99 |

Die Dimension-Zeiten sind auf den Takt gelegt (~115 BPM), damit die Loops sauber schließen. Deine Originalwerte stehen als Kommentar daneben.

### Black Blizzard

- Neue Attacke **Schneesturm**: Eine Wand leuchtet weiß, dann fegen Reihen aus Schneeflocken durch die Arena. Hinter eine Säule, Löcher reinschießen oder im richtigen Moment hochspringen.
- „HAS LDM: YES“: Ab 50 % schrumpft er um 33 % und wird schneller.
- **Design: schwarzer Schneesturm.** Grauer Sturmhimmel, dichter Nebel, schwarze Flocken. Ringsum steht eine riesige Bergkette mit eisigen Kanten.
- In der Wutphase werden die Berge **grau** und schießen **Laser** in den Himmel und über die Arena (nur Deko, im Takt der Musik).
- Ist Black Blizzard besiegt, legt sich der Sturm und die Berge faden ins Schwarze.

### Titan Complex

- „HAS LDM: NO“: kein Schild, dafür viel HP und harte Attacken.
- Ab 60 % kommt der **XL-Modus**: Er wird größer und schneller und feuert immer zwei Attacken auf einmal.
- **Design: komplett ausgerastetes Gewitter.** Bunte Blitze (pink, blau, gelb, rot, lila, grün, orange) und eine Wolkendecke, die in der Blitzfarbe aufleuchtet. Schon im Anmarsch (Gang C/D) regnet und blitzt es. Im Kampf: auf jede 16tel Blitze zwischen den Wolken, auf jeden Beat Einschläge, auf jeden 4. eine Salve, auf jeden 16. alles auf einmal. Im XL-Modus doppelt. Ohne Sound, nur Licht.

In den Arenen gibt es **Deckung**: Säulen blocken Laser, Orbs und Schüsse, und auf niedrigen Plattformen laufen Bodenwellen und Lava unter dir durch.

### SITE

- **Design:** Ab Gang E hängen 16 Screenshots aus dem Level zufällig verteilt am Himmel (bei jedem Start anders, `assets/img/site_bg1/2.webp`). Im Kampf poppen sie im Takt, ab Phase 2 kreisen sie um den Raum.
- Dazu läuft im Kampf **alles zusammen**: Phase 1 schwarzer Schneesturm + Bergkette + Blitze im Takt. **Ab Phase 2 Laser-Modus** (Berge grau, Laser) + volles Gewitter. Phase 3 alles auf Anschlag. Nach dem Sieg faden die Berge ins Schwarze.
- SITE hat einen Schild („OBJECTS: 74,646“). Darauf schießen bringt nichts.
- Zerstör die grünen **LDM-Pylonen** im Raum (sie droppen Heilung). Ab Phase 2 liegen einige oben auf Plattformen. Sind alle weg, ist der Schild für ein paar Sekunden unten. Dann voll drauf, am besten mit dem Raketenwerfer.
- 3 Phasen (bei 33 % und 66 %). Jede Phase braucht mindestens einen Pylonen-Zyklus und hat mehr Pylonen und härtere Attacken.
- Schwerer als die Minibosse: 2350 HP, 4–6 Pylonen, nur 8 Sekunden ohne Schild, kürzere Pausen, **Kombo-Attacken** (zwei auf einmal), ab Phase 2 schießt er auch ohne Schild weiter, in Phase 3 kommt der Schneesturm dazu.

### Attacken (Minibosse + SITE)

Alle Bälle haben Gesichter aus den Kuckuckonline-KI-Bildern.

- **Gesichts-Bälle**: verfolgen dich leicht. Ausweichen, abschießen oder hinter Deckung.
- **Bodenwelle**: drüberspringen oder auf eine Plattform.
- **Laser**: zielt auf dich, blinkt, feuert. Seitlich wegdashen oder hinter eine Säule.
- **Ball-Spirale**: dreht sich auf Brusthöhe. Lücken nutzen oder Deckung.
- **Ball-Regen**: rote Ringe am Boden, gleich schlägt es ein. Einer zielt dahin, wo du gleich bist.
- **Glatzen-Rakete**: großer Glatzkopf-Ball, verfolgt dich hartnäckig, explodiert. Hält mehrere Treffer aus.
- **Schneesturm** (Black Blizzard, SITE Phase 3): Flocken-Wände fegen durch den Raum.
- **Lava-Felder** (SITE Phase 3): Kacheln blinken, dann brennen sie.
- Der Balken oben zeigt „NORMAL MODE x %“. Beim Tod siehst du deinen Prozentwert, und der Attempt-Zähler geht hoch.

## Musik reinpacken

Die Songs kommen aus dem Geometry-Dash-Ordner (`%LOCALAPPDATA%\GeometryDash\<SongID>.mp3`):

- `assets/audio/dimension.mp3`: 709578, Dimension (Black Blizzard)
- `assets/audio/accelerate.mp3`: 576177, Accelerate (SITE)
- `assets/audio/ele.mp3`: ELE SPONGEBOB (aus `Music\Downloads`, für die ELE-Zone)
- `assets/audio/godcomplex.mp3`: 723722, God Complex RMX (Titan Complex)

Fehlt eine Datei, spielt das Game Platzhalter-Beeps. Die Zeiten stehen in `js/config.js` (`music.sections`), welcher Raum was spielt in `js/level.js`.

## Running Gags (aus Kuckuckonline)

- **Acer-Stuhl** steht in jedem Abschnitt (Hauptzeuge → schon wieder → beantragt Zeugenschutz → will nur zuschauen). Draufschießen lässt ihn drehen und antworten.
- **Steve** wird gesucht (732 Demons), später das Update: 733, weiterhin vermisst.
- **Wildschwein**: erst A3 Richtung Köln, später „hier. gerade eben.“
- **Marbles-Tür**: geht nie auf. „gleich.“
- **ELE SPONGEBOB-Zone**: der Chat macht es an, die Musik eiert kurz, dann blendet der echte ELE-SPONGEBOB-Song ein (ab Sekunde 22), solange du in der Zone stehst.
- **Heilung**: In jedem Kampf tauchen regelmäßig kleine Heil-Items in der Arena auf (alle 7–8 s, max. 4 gleichzeitig): **Monster White** (+14, Vorrat: kritisch), **Marbles** (+9, gleich.) und **Baby-Lolli** (+9). Die LDM-Pylonen droppen weiter Monster White. Einstellbar in `js/config.js` → `heals`.
- **Tung Tung Tung Sahur** mit Holz und Triple-T-Poster.
- Tod in Minibossen: „WEGGEWEHT – Vorfall Nr. X · Jughead wurde informiert“.
- Oben läuft ein **Eilmeldungen-Ticker** (Texte in `js/config.js` → `ticker`).
- Wave-carried-Witze sind bewusst raus.

## Bilder

- `assets/img/balls/`: runde Gesichter für die Bälle (aus Kuckuckonline ausgeschnitten)
- `assets/img/posters/`: Poster an den Wänden
- Aussortiert, weil nicht stream-tauglich: `uwu-anime`, `parfuem-creed`, `crazy-leaderboard` (echte fremde Promis)

## Lokal starten

Braucht einen kleinen Webserver (Doppelklick auf `index.html` reicht nicht):

```powershell
python -m http.server 8080
```

Dann http://localhost:8080 öffnen. Three.js wird beim Start aus dem Internet (jsDelivr) geladen.

## Steuerung

Maus-Empfindlichkeit: Regler im Titelbildschirm und im Pause-Menü (ESC), wird im Browser gespeichert.
In Kämpfen leuchtet der Bildschirmrand im Takt der Musik.

| Taste | Aktion |
|---|---|
| WASD | laufen |
| Maus | zielen |
| Linksklick (gedrückt halten) | schießen |
| Leertaste | springen (kurz tippen = kleiner Sprung) |
| Shift | Dash (kurz unverwundbar) |
| 1 / 2 / 3, Mausrad | Waffe wechseln |
| ESC | Pause |
| I | Debug-Overlay |
| B *(nur mit Overlay)* | alle Waffen und direkt vor den Bossraum |
| N *(nur mit Overlay)* | aktuellen Gegner schwächen |

## Anpassen (`js/config.js`)

- **Minibosse**: Name, PNG (`image: 'assets/img/name.png'`), HP, Attacken, Waffen-Drop.
- **Schilder** in den Gängen: hier kommt die Lore rein (Texte in Laufreihenfolge).
- **Waffen**: Schaden, Feuerrate, Streuung.
- **Boss**: HP, Dauer der Verwundbarkeit, Phasen-Texte.

## Dateien

- `js/main.js`: Spielablauf (Titel, Kämpfe, Tod/Respawn, Credits)
- `js/level.js`: Grundriss (Gänge, Räume, Treppen, Deckung, Lautstärke-Verlauf), Deko und Gags
- `js/props.js`: Acer-Stuhl, Monster-White-Dose, Marbles-Tür, Holz
- `js/atmosphere.js`: Wetter & Hintergrund (schwarzer Schneesturm + Berge + Laser, Gewitter, SITE-Screenshots am Himmel)
- `js/physics.js`: Kollision (Wände, Treppen steigen, Plattformen, Strahlen)
- `js/player.js`: Bewegung, Dash, Waffen
- `js/enemies.js`: Minibosse und SITE
- `js/combat.js`: Projektile, Wellen, Laser, Lava, Pickups, Effekte
- `js/audio.js`: Musik-System (mehrere Songs, Loops, Crossfades) + Soundeffekte
- `js/fx.js`: Screenshake, Flashes
- `js/hud.js`: Anzeigen

## Auf GitHub Pages veröffentlichen

1. Repo auf GitHub anlegen und alles hochladen.
2. Settings → Pages → Source: „Deploy from a branch“, Branch `main`, Ordner `/ (root)`.
3. Nach ca. 1 Minute läuft das Game unter `https://<dein-name>.github.io/<repo-name>/`.

Hinweis: Bei einem öffentlichen Repo kann jeder die Dateien sehen, auch die MP3.
