# iraquint.com

My personal site: a 400m night race through my career. Scroll to run a lap of
a 3D stadium; each split is a gate on the track and a card on screen, and the
finish line has my links.

**Live at [iraquint.com](https://iraquint.com)**

## Stack

- [Next.js](https://nextjs.org) 15 (App Router), React 19
- [three.js](https://threejs.org) for the stadium, with bloom post-processing
- Barlow Condensed, Geist and Geist Mono via `next/font`
- Deployed on [Vercel](https://vercel.com)

## Running locally

```bash
npm install
npm run dev
```

Then open http://localhost:3000.

## Layout

```
app/
  layout.js              fonts, metadata, analytics
  page.js                renders <Track />
  globals.css            the overlay: HUD, cards, countdown, finish
components/track/
  content.js             every word on the run, and where each stop sits
  Track.jsx              scroll → race progress; HUD, cards, minimap, keys
  scene.js               the stadium and the run: camera, clock, finish
  build.js               set pieces: sky, skyline, crowd, floodlights, pacers
  textures.js            canvas-drawn textures: banners, jumbotron, clock
  oval.js                400m oval geometry (pure math, no three.js)
  music.js               the soundtrack
  Icon.jsx               link glyphs
public/assets/           resume PDF and photo
next.config.mjs          /resume → current PDF; /train → /
```

Scroll position is race progress. The first 4% of the page is the aerial
shot and the countdown, the race runs to 95%, and the rest is the cooldown
past the line. To change copy or add a stop, edit `content.js`: gates,
cards, the minimap and the jumbotron all read from it.

## Music

`components/track/music.js` is an original dark trap beat (808s, bells, rolling hats) synthesised with
Web Audio, no audio files. It starts on the first click or key press (browsers
block audio before one) and follows the race: intro, "Go", gates, finish.

The page works without WebGL: the cards still advance with scroll over a
CSS sky.
