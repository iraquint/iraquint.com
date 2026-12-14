import * as THREE from "three";

// Every texture in the stadium is drawn on a canvas at runtime: no image
// downloads beyond the one photo, and text uses the page's own fonts.

export const COLORS = {
  ink: "#0a0b10",
  track: "#c4452c",
  lime: "#d4ff3f",
  cyan: "#5ff3ff",
  paper: "#f5f2ea",
  pink: "#ff3d7f",
};

// next/font gives the families hashed names; the layout exposes them as CSS
// variables so canvas text can use the same faces as the page.
export function fonts() {
  const css = getComputedStyle(document.documentElement);
  const display = css.getPropertyValue("--font-display").trim() || "Impact, sans-serif";
  const mono = css.getPropertyValue("--font-mono").trim() || "ui-monospace, monospace";
  return { display, mono };
}

function canvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")];
}

function tex(c, { repeat = false, srgb = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

// Rubberised track: terracotta with fine speckle.
export function trackTexture() {
  const [c, g] = canvas(512, 512);
  g.fillStyle = COLORS.track;
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 26000; i++) {
    const v = Math.random();
    g.fillStyle = v < 0.5 ? `rgba(40,8,0,${0.12 + Math.random() * 0.18})` : `rgba(255,190,150,${0.06 + Math.random() * 0.12})`;
    g.fillRect(Math.random() * 512, Math.random() * 512, 1.6, 1.6);
  }
  return tex(c, { repeat: true });
}

// Infield grass, mowed in stripes. One texture tile covers 24m.
export function grassTexture() {
  const [c, g] = canvas(512, 512);
  for (let i = 0; i < 8; i++) {
    g.fillStyle = i % 2 ? "#1f5a2c" : "#246b33";
    g.fillRect(i * 64, 0, 64, 512);
  }
  for (let i = 0; i < 30000; i++) {
    g.fillStyle = `rgba(${Math.random() < 0.5 ? "0,20,0" : "120,200,110"},${Math.random() * 0.14})`;
    g.fillRect(Math.random() * 512, Math.random() * 512, 1, 2 + Math.random() * 3);
  }
  return tex(c, { repeat: true });
}

// Concrete for the apron and stands.
export function concreteTexture(base = "#3b3d48") {
  const [c, g] = canvas(256, 256);
  g.fillStyle = base;
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = `rgba(${Math.random() < 0.5 ? "0,0,0" : "255,255,255"},${Math.random() * 0.06})`;
    g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  return tex(c, { repeat: true });
}

// White paint on transparent, for lane numbers and the infield name.
export function paintTexture(text, { w = 512, h = 512, size = 380, font, italic = true, align = "center" } = {}) {
  const [c, g] = canvas(w, h);
  g.fillStyle = "rgba(245,242,234,0.92)";
  g.font = `${italic ? "italic " : ""}800 ${size}px ${font}`;
  g.textAlign = align;
  g.textBaseline = "middle";
  g.fillText(text, align === "center" ? w / 2 : 0, h / 2 + size * 0.04);
  return tex(c);
}

// Banner for a checkpoint gate: number block, label, title, chevrons.
export function gateTexture({ num, label, title, logo, logoIcon = 0 }, font, accent = COLORS.lime) {
  const W = 2048;
  const H = 440;
  const [c, g] = canvas(W, H);
  g.fillStyle = "#07080c";
  g.fillRect(0, 0, W, H);
  // Number block, cut on a slant.
  g.fillStyle = accent;
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(520, 0);
  g.lineTo(440, H);
  g.lineTo(0, H);
  g.closePath();
  g.fill();
  g.fillStyle = "#07080c";
  g.font = `italic 800 ${num.length > 2 ? 210 : 300}px ${font}`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(num, 240, H / 2 + 10);
  // Label and title.
  g.textAlign = "left";
  g.fillStyle = accent;
  g.font = `italic 700 86px ${font}`;
  g.fillText(label.toUpperCase(), 560, 120);
  g.fillStyle = COLORS.paper;
  g.font = `italic 800 190px ${font}`;
  g.fillText(title.toUpperCase(), 556, 290, W - 820);
  // Speed chevrons on the right.
  g.fillStyle = accent;
  for (let i = 0; i < 3; i++) {
    const x = W - 220 + i * 60;
    g.globalAlpha = 0.35 + i * 0.3;
    g.beginPath();
    g.moveTo(x, 110);
    g.lineTo(x + 40, 110);
    g.lineTo(x + 100, H / 2);
    g.lineTo(x + 40, H - 110);
    g.lineTo(x, H - 110);
    g.lineTo(x + 60, H / 2);
    g.closePath();
    g.fill();
  }
  g.globalAlpha = 1;
  // Hairline frame.
  g.strokeStyle = accent;
  g.lineWidth = 10;
  g.strokeRect(5, 5, W - 10, H - 10);
  const t = tex(c);
  // The company's logo, in white, takes the title's place once it loads.
  // Until then (or if it fails) the name in type stands in.
  if (logo) {
    const img = new Image();
    img.onload = () => {
      const box = { x: 560, y: 152, w: W - 840, h: 236 };
      const k = Math.min(box.w / img.naturalWidth, box.h / img.naturalHeight);
      const w = img.naturalWidth * k;
      const h = img.naturalHeight * k;
      const [lc, lg] = canvas(Math.ceil(w), Math.ceil(h));
      lg.drawImage(img, 0, 0, w, h);
      if (logoIcon) {
        // A full-colour icon on the left stays as it is; only the dark
        // wordmark beside it turns white, to read on the dark banner.
        const x0 = Math.round(w * logoIcon);
        const d = lg.getImageData(x0, 0, Math.ceil(w) - x0, Math.ceil(h));
        for (let i = 0; i < d.data.length; i += 4) {
          if (d.data[i] + d.data[i + 1] + d.data[i + 2] < 240) d.data[i] = d.data[i + 1] = d.data[i + 2] = 245;
        }
        lg.putImageData(d, x0, 0);
      } else {
        lg.globalCompositeOperation = "source-in";
        lg.fillStyle = COLORS.paper;
        lg.fillRect(0, 0, w, h);
      }
      g.fillStyle = "#07080c";
      g.fillRect(box.x - 10, box.y - 6, box.w + 20, box.h + 30);
      g.drawImage(lc, box.x, box.y + (box.h - h) / 2);
      t.needsUpdate = true;
    };
    img.src = logo;
  }
  return t;
}

// The ad ribbon in front of the stands. Scrolls by animating texture offset.
export function ribbonTexture(font) {
  const W = 4096;
  const H = 128;
  const [c, g] = canvas(W, H);
  const items = [
    ["IRA QUINT", COLORS.lime],
    ["PRODUCT ENGINEER", COLORS.paper],
    ["WASHINGTON, D.C.", COLORS.cyan],
    ["ZERO TO ONE", COLORS.pink],
    ["SHIP IT", COLORS.lime],
    ["400M", COLORS.paper],
  ];
  g.fillStyle = "#050507";
  g.fillRect(0, 0, W, H);
  g.font = `italic 800 92px ${font}`;
  g.textBaseline = "middle";
  let x = 30;
  let i = 0;
  while (x < W) {
    const [text, color] = items[i % items.length];
    g.fillStyle = color;
    g.fillText(text, x, H / 2 + 4);
    x += g.measureText(text).width + 40;
    g.fillStyle = "rgba(255,255,255,0.35)";
    g.fillText("/", x, H / 2 + 4);
    x += 70;
    i++;
  }
  // LED grain.
  g.fillStyle = "rgba(0,0,0,0.35)";
  for (let y = 0; y < H; y += 4) g.fillRect(0, y, W, 1);
  for (let xx = 0; xx < W; xx += 4) g.fillRect(xx, 0, 1, H);
  const t = tex(c, { repeat: true });
  t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

// A floodlight panel: rows of hot white bulbs.
export function floodTexture() {
  const [c, g] = canvas(256, 160);
  g.fillStyle = "#111";
  g.fillRect(0, 0, 256, 160);
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 7; x++) {
      const cx = 22 + x * 35;
      const cy = 24 + y * 37;
      const grd = g.createRadialGradient(cx, cy, 0, cx, cy, 16);
      grd.addColorStop(0, "#ffffff");
      grd.addColorStop(0.5, "#fff6e0");
      grd.addColorStop(1, "rgba(255,230,180,0)");
      g.fillStyle = grd;
      g.fillRect(cx - 16, cy - 16, 32, 32);
    }
  }
  return tex(c);
}

// A soft radial glow, for floodlight glare and sky sparkle.
export function glowTexture() {
  const [c, g] = canvas(128, 128);
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, "rgba(255,255,255,1)");
  grd.addColorStop(0.15, "rgba(255,245,225,0.7)");
  grd.addColorStop(0.45, "rgba(255,220,170,0.15)");
  grd.addColorStop(1, "rgba(255,220,170,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  return tex(c);
}

// The jumbotron. Redrawn whenever what it shows changes.
export class Jumbotron {
  constructor({ display, mono }, photoSrc) {
    [this.c, this.g] = canvas(1280, 720);
    this.texture = tex(this.c);
    this.display = display;
    this.mono = mono;
    this.photo = null;
    this.state = null;
    const img = new Image();
    img.onload = () => {
      this.photo = img;
      if (this.state) this.draw(this.state);
    };
    img.src = photoSrc;
  }

  draw(state) {
    this.state = state;
    const { g, display, mono } = this;
    const W = 1280;
    const H = 720;
    g.fillStyle = "#06070b";
    g.fillRect(0, 0, W, H);

    // Diagonal sweep in the background.
    const grd = g.createLinearGradient(0, 0, W, H);
    grd.addColorStop(0, "rgba(212,255,63,0.16)");
    grd.addColorStop(0.5, "rgba(95,243,255,0.05)");
    grd.addColorStop(1, "rgba(255,61,127,0.14)");
    g.fillStyle = grd;
    g.fillRect(0, 0, W, H);

    const header = (text) => {
      g.fillStyle = COLORS.lime;
      g.fillRect(0, 0, W, 78);
      g.fillStyle = "#06070b";
      g.font = `italic 800 56px ${display}`;
      g.textBaseline = "middle";
      g.textAlign = "left";
      g.fillText(text, 36, 42);
      g.textAlign = "right";
      g.fillText("LIVE ●", W - 36, 42);
    };

    const portrait = (x, y, size) => {
      if (!this.photo) return;
      g.save();
      g.beginPath();
      g.moveTo(x + 40, y);
      g.lineTo(x + size, y);
      g.lineTo(x + size - 40, y + size);
      g.lineTo(x, y + size);
      g.closePath();
      g.clip();
      g.drawImage(this.photo, x, y, size, size);
      g.restore();
      g.strokeStyle = COLORS.lime;
      g.lineWidth = 8;
      g.beginPath();
      g.moveTo(x + 40, y);
      g.lineTo(x + size, y);
      g.lineTo(x + size - 40, y + size);
      g.lineTo(x, y + size);
      g.closePath();
      g.stroke();
    };

    if (state.kind === "photo" || state.kind === "hero") {
      header(state.kind === "hero" ? "TONIGHT · 400M" : "NOW RUNNING");
      portrait(70, 130, 520);
      g.textAlign = "left";
      g.textBaseline = "alphabetic";
      g.fillStyle = COLORS.paper;
      g.font = `italic 800 170px ${display}`;
      g.fillText("IRA", 640, 330);
      g.fillText("QUINT", 640, 490);
      g.fillStyle = COLORS.lime;
      g.font = `600 40px ${mono}`;
      g.fillText(state.kind === "hero" ? "PRODUCT ENGINEER · D.C." : "LANE 4 · PRODUCT ENGINEER", 646, 580);
    } else if (state.kind === "stat") {
      header(state.title);
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillStyle = COLORS.lime;
      let size = 330;
      g.font = `italic 800 ${size}px ${display}`;
      while (g.measureText(state.big).width > W - 140) {
        size -= 10;
        g.font = `italic 800 ${size}px ${display}`;
      }
      g.fillText(state.big, W / 2, 370);
      g.fillStyle = COLORS.paper;
      g.font = `600 46px ${mono}`;
      g.fillText(state.label, W / 2, 620);
    } else if (state.kind === "board") {
      header("LEADERBOARD");
      g.textBaseline = "middle";
      state.rows.forEach(([ini, score], i) => {
        const y = 150 + i * 92;
        g.fillStyle = i === 0 ? COLORS.lime : "rgba(255,255,255,0.06)";
        if (i === 0) g.globalAlpha = 0.16;
        g.fillRect(40, y - 40, W - 80, 80);
        g.globalAlpha = 1;
        g.textAlign = "left";
        g.fillStyle = i === 0 ? COLORS.lime : COLORS.paper;
        g.font = `600 44px ${mono}`;
        g.fillText(String(i + 1).padStart(2, "0"), 70, y);
        g.font = `italic 800 76px ${display}`;
        g.fillText(ini, 200, y + 4);
        g.textAlign = "right";
        g.font = `700 60px ${mono}`;
        g.fillText(score.toLocaleString("en-US"), W - 70, y);
      });
    } else if (state.kind === "finish") {
      header("FINISH · 400M");
      portrait(70, 130, 520);
      g.textAlign = "left";
      g.textBaseline = "alphabetic";
      g.fillStyle = COLORS.paper;
      g.font = `600 44px ${mono}`;
      g.fillText("YOUR TIME", 650, 230);
      g.fillStyle = COLORS.lime;
      g.font = `italic 800 230px ${display}`;
      g.fillText(state.time || "--.--", 640, 440);
      g.fillStyle = COLORS.paper;
      g.font = `600 40px ${mono}`;
      // The note can run long (a full name), so wrap it to the screen.
      const words = (state.note || "").toUpperCase().split(" ");
      const lines = [""];
      for (const w of words) {
        const tryLine = lines[lines.length - 1] ? `${lines[lines.length - 1]} ${w}` : w;
        if (g.measureText(tryLine).width > W - 700 && lines[lines.length - 1]) lines.push(w);
        else lines[lines.length - 1] = tryLine;
      }
      lines.slice(0, 2).forEach((line, i) => g.fillText(line, 650, 520 + i * 50));
      g.fillText("THANKS FOR RUNNING", 650, 640);
    }

    // Scanlines, so it reads as a screen and not a poster.
    g.fillStyle = "rgba(0,0,0,0.22)";
    for (let y = 0; y < H; y += 4) g.fillRect(0, y, W, 1.5);
    this.texture.needsUpdate = true;
  }
}

// The race clock on the finish gantry.
export class Clock {
  constructor(mono) {
    [this.c, this.g] = canvas(512, 160);
    this.texture = tex(this.c);
    this.mono = mono;
    this.last = "";
    this.draw("00.00");
  }

  draw(text) {
    if (text === this.last) return;
    this.last = text;
    const { g } = this;
    g.fillStyle = "#050507";
    g.fillRect(0, 0, 512, 160);
    g.fillStyle = COLORS.lime;
    g.font = `700 120px ${this.mono}`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(text, 256, 86);
    this.texture.needsUpdate = true;
  }
}
