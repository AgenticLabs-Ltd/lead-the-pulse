# Lead the Pulse

An original, self-contained browser arcade game. Read a pulse's visible motion, predict where it will leave the central cover, and fire while it is hidden. Clear five sectors before integrity reaches zero. Each sector changes the aim conditions, and each checkpoint offers one of two upgrades. The game uses original vector shapes, system fonts, and generated Web Audio tones. There are no packages, external assets, network requests, tracking, ads, or player logins.

## Play locally

Open `index.html` in a current desktop browser, or serve this directory with `python -m http.server 8000` and open `http://localhost:8000/`. Sound is optional and off by default. The first frame and all gameplay work offline.

Move the mouse to aim. Click the pulse's predicted far-side exit **while it is hidden**. Space fires at the last pointer position. An early shot is ignored; there is one scored shot per pulse. Between sectors, click an upgrade card or use Tab and Enter. A run has 25 pulses, five per sector. A miss costs one integrity; clearing a sector repairs one. Every third perfect intercept also repairs one. A run ends on zero integrity or after sector five.

Sector conditions build in stages:

1. **Orbit:** a clean trajectory.
2. **Drift:** an arrow above cover reveals a vertical crosswind shift; compensate at the exit.
3. **Phantom:** the pulse blinks, while its trail remains visible.
4. **Turbulence:** combine crosswind and blink.
5. **Core:** faster motion, crosswind, blink, and a dim trailing echo.

The four upgrade decisions change aim width versus points, integrity versus crosswind, speed versus points, and final-sector visibility versus streak reward. The same UTC day uses the same base pulse sequence, so replaying with a different build is meaningful. The local board stores only a three-character callsign and score in this browser's `localStorage`; it does not sync across browsers or machines. `?board=1` displays the same board at a larger size on the same origin and browser profile.

## OpenGame Game Jam #1 entry

This project and its gameplay were first created **November 26, 2026**, after the jam opened on November 18, 2026. The original short prototype was created that day and then developed into this sector campaign on the same date. It was not a pre-jam game. The intended genre is **Puzzle & Casual** (`puzzle-casual`).

The [official rules](https://opengame.io/rules) require a complete browser-native game with a root `index.html`, no download or login before play, responsive desktop viewports, and original or licensed assets. This local build provides those game assets, a replayable loop, and an `opengame.json` manifest. On November 26, `opengame check . --build --json` passed with no findings using CLI 0.13.10 (five exported files). The hosted review passed, and [the game was published](https://opengame.io/g/n79zzb67f6) under `@0xsas` as jam entry `e5eb3be4-5a7b-4fed-b673-b5f5482961e1`.

### Chroma Awards media

The `chroma-gameplay.mp4` video shows eight successful pulses and an upgrade in the browser game. The `chroma-thumbnail.png` image shows the playable interface. OpenAI Codex assisted with design, implementation, and testing. No sponsor model is used in the build. Chroma requires a public, embeddable game link and downloadable video link; a Chroma entry has not yet been submitted.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Game, HUD, choices, results, and local board markup |
| `style.css` | Responsive desktop and narrow-screen layout |
| `game.js` | Seeded pulse simulation, sector rules, upgrades, scoring, canvas rendering, and local board |
| `opengame.json` | OpenGame project manifest; local CLI validation passed |
| `LICENSE` | MIT open-source license |
| `chroma-gameplay.mp4` | Browser gameplay recording for a Chroma entry |
| `chroma-thumbnail.png` | Gameplay image for a Chroma entry |
