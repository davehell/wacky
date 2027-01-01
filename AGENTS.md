# AGENTS.md

Rules for anyone (human or agent) who changes this repo.

## Project

**Divoká kola** — an arcade kart racer for children in the spirit of the 1994 DOS game Wacky Wheels,
rebuilt with modern 3D graphics. Plain JavaScript (ES modules) + [three.js](https://threejs.org/) r128,
served and built by Vite. No framework, no backend, no image or audio assets: every model, texture and
sound is generated in code. The one exception is the app icon in `public/` (see below).

The audience is children: characters must be cute and recognisable at a glance, **including from behind**
(the camera sits behind the kart), and sound must never be harsh, boomy or monotonous.

## Layout

| File                | What lives there                                                                   |
| ------------------- | ---------------------------------------------------------------------------------- |
| `index.html`        | HUD, menu, pause and results markup                                                |
| `src/styles.css`    | all styles; colours as custom properties on `:root`                                |
| `src/util.js`       | small helpers (`clamp`, `col`, `store`…)                                           |
| `src/render.js`     | renderer, scene, camera, sky, sun, `canvasTex`, material cache `std`, `mesh`       |
| `src/track.js`      | the circuits (spline, road, curbs, fences, surfaces), scenery, track queries       |
| `src/surfaces.js`   | ground, road, verge, curb, fence, shortcut, ice and sand materials for each kind of nature, noise |
| `src/nature.js`     | trees, cacti, rocks, the mountains on the horizon and the standing grass           |
| `src/venue.js`      | start gantry, grandstand and crowd, flags, tents, hot-air balloons                 |
| `src/life.js`       | birds, butterflies, sheep, penguins on the pond, tumbleweeds, dust devils          |
| `src/island.js`     | the tropical island: coast, sea, palms, beaches, crabs, dolphins, the volcano      |
| `src/moon.js`       | the Moon: Earth and stars, craters, the base, the rocket, rovers, aliens, saucers  |
| `src/city.js`       | the city: houses, shops, towers, the town hall, parks, the big wheel, trams, cars  |
| `src/lamps.js`      | the evening's lamps and torches and the karts' headlights                          |
| `src/sky.js`        | the painted sky with clouds and the light it gives                                 |
| `src/characters.js` | the six animal drivers and their menu portraits                                    |
| `src/karts.js`      | the kart itself: bodywork with glossy paint, wheels, exhausts                      |
| `src/items.js`      | item boxes, hedgehog projectile, fireball, ice-cream hazard, HUD icons             |
| `src/hedgehogs.js`  | hedgehogs sitting on the road as ammo pickups, their activities and props         |
| `src/podium.js`     | the podium after the finish: blocks, confetti, the cup and each animal's cheering  |
| `src/particles.js`  | pooled particles: sparks of light and soft puffs of smoke and dust                 |
| `src/glow.js`       | halos, turbo flames and the contact shadow under a kart                            |
| `src/wheels.js`     | dust, snow and smoke from the wheels, skid marks and ruts                          |
| `src/audio.js`      | Web Audio: synthesised engine, opponents' engines with doppler, wind, skid, sfx    |
| `src/music.js`      | background music composed on the fly: songs, instruments, scheduler                |
| `src/menunav.js`    | walking over the menu, pause and results by keyboard and gamepad                   |
| `src/main.js`       | game state, input, kart physics, AI, HUD, menu, main loop                          |
| `public/`           | PWA files copied as they are: `manifest.webmanifest`, service worker `sw.js`, icons |
| `tools/`            | dev-only pages, not part of the build: `icon.html` renders the app icon            |

## Conventions

- **App icon exception.** The app icon is the game's own 3D hedgehog on the toilet, rendered by the
  dev-only page `tools/icon.html?size=N` (`toiletHedgehog()` in `src/hedgehogs.js`). Its renders
  `public/icon-180.png`, `icon-192.png` and `icon-512.png` are committed, because an installed app needs
  real image files; they are the only binary images in the repo. After changing the hedgehog, the
  toilet or `tools/icon.js`, render the three PNGs again (for example by screenshotting the canvas in
  the preinstalled Chromium) and bump `CACHE` in `public/sw.js`, so installed apps pick up the change.

- **Code, comments and identifiers in English.** User-facing text (menu, HUD) in **Czech**.
- Colours in code go through `col(hex)` (sRGB → linear); canvas textures through `canvasTex`.
- Materials come from `std(hex, opts)` so identical materials are shared.
- `three` stays pinned at `0.128.0`. Newer versions changed colour management and removed
  `outputEncoding`; upgrading is a deliberate task of its own, not a side effect.
- Coordinates: a kart's forward vector is `(sin h, cos h)`; **increasing `h` turns left**.
  `S[i]` is the track's sideways vector (local +x of `trackFrame`).
- The menu shows the date, time and id of the commit the game was built from (`APP_COMMIT` in
  `vite.config.js`), so it is easy to see whether a device has the latest game.
- Keep the game runnable by opening the dev server — no build step may be required for play.

## Before handing work back

```
npm run lint
npm run build
```

Both must pass. Then play a race in the browser (`npm run dev`): a visual or audio change is verified
by looking and listening, not by reading the code.

## Commits

One change, one commit, message in Czech, a short description only.
