"use client";

import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { track } from "@vercel/analytics";
import { STOPS, LINKS, EMAIL, ASK, HERO_END, FINISH_AT, RACE, progressAt, distanceAt, stopAt, gateAt, stopMark, formatTime, finishNote, WORLD_RECORD } from "./content";
import { frame, laneCenter, T_START } from "./oval";
import Icon from "./Icon";
import { createSoundtrack } from "./music";

// The page: a fixed WebGL stadium behind a tall, empty scroll track. Scroll
// position is race progress. Everything readable lives here in the DOM, over
// the canvas, so it's selectable, crawlable, and works without WebGL.

const LANE = laneCenter(4);
const tAt = (r) => T_START + r / RACE;

// Minimap: the oval from above, in SVG units of metres.
const MAP_PATH = (() => {
  const f = {};
  let d = "";
  for (let i = 0; i <= 160; i++) {
    frame(i / 160, LANE, f);
    d += `${i ? "L" : "M"}${f.x.toFixed(1)} ${f.z.toFixed(1)}`;
  }
  return d + "Z";
})();
// Rounded: server and browser can differ in the last digits of the trig,
// which React reports as a hydration mismatch on the minimap.
const mapPoint = (r) => {
  const f = frame(tAt(r), LANE);
  return [Math.round(f.x * 100) / 100, Math.round(f.z * 100) / 100];
};

const FINISH = STOPS.findIndex((s) => s.id === "finish");

// Body copy with named phrases turned into links.
function Linked({ text, links }) {
  if (!links) return text;
  const keys = Object.keys(links);
  const parts = text.split(new RegExp(`(${keys.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`));
  return parts.map((part, i) =>
    links[part] ? (
      <a key={i} href={links[part]} target="_blank" rel="noopener">
        {part}
      </a>
    ) : (
      <Fragment key={i}>{part}</Fragment>
    ),
  );
}

function scrollMax() {
  return Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
}

function runTo(p, smooth = true) {
  window.scrollTo({ top: p * scrollMax(), behavior: smooth ? "smooth" : "auto" });
}

// Stop i's scroll position: -1 is the blocks, STOPS.length the cooldown.
function buzz(pattern) {
  try {
    if (window.matchMedia("(pointer: coarse)").matches) navigator.vibrate?.(pattern);
  } catch {}
}

// Once you've crossed the line there's no running back: the scroll floor.
const lockFloor = () => FINISH_AT * scrollMax();

const stopProgress = (i) => (i < 0 ? 0 : i >= STOPS.length ? 1 : progressAt(stopMark(STOPS[i])) + 0.004);

// What one key press covers: the blocks, then each gate with a halfway
// point between gates, so it takes two presses to reach the next one.
const BEATS = [{ p: 0, stop: -1 }];
STOPS.forEach((s, i) => {
  if (i > 0) BEATS.push({ p: progressAt((stopMark(STOPS[i - 1]) + stopMark(s)) / 2), stop: null });
  BEATS.push({ p: stopProgress(i), stop: i });
});
BEATS.push({ p: 1, stop: STOPS.length });
const beatOf = (i) => BEATS.findIndex((b) => b.stop === i);

export default function Track() {
  const canvasRef = useRef(null);
  const timeRef = useRef(null);
  const distRef = useRef(null);
  const speedRef = useRef(null);
  const dotRef = useRef(null);
  const barRef = useRef(null);
  const seen = useRef({ stop: -2, phase: "", final: undefined });
  // Analytics: what this lap has already reported, so each event is sent
  // once per lap. Cleared by "Run it back".
  const sent = useRef(new Set());
  const once = (key, name, props) => {
    if (sent.current.has(key)) return;
    sent.current.add(key);
    track(name, props);
  };
  const [stop, setStop] = useState(-1);
  const [phase, setPhase] = useState("hero");
  const [finalTime, setFinalTime] = useState(null);
  const [webgl, setWebgl] = useState(true);
  const [ready, setReady] = useState(false);
  const [sound, setSound] = useState(false);
  const musicRef = useRef(null);
  const apiRef = useRef(null);
  const rRef = useRef(0);
  const lastStepRef = useRef(0);
  const navRef = useRef(null);
  const stepRef = useRef(() => {});
  // Crossed the line: the lap is locked in until "Run it back".
  const lockRef = useRef(false);
  const [locked, setLocked] = useState(false);
  // Phones show a short card; "More" opens the rest.
  const [more, setMore] = useState(false);

  const onFrame = useCallback((s) => {
    rRef.current = s.r;
    if (timeRef.current) timeRef.current.textContent = formatTime(s.elapsed);
    if (distRef.current) distRef.current.textContent = String(Math.round(Math.min(s.r, RACE))).padStart(3, "0");
    if (speedRef.current) speedRef.current.textContent = s.speed.toFixed(1);
    if (dotRef.current) {
      const [x, z] = mapPoint(s.r);
      dotRef.current.setAttribute("cx", x.toFixed(2));
      dotRef.current.setAttribute("cy", z.toFixed(2));
    }
    if (barRef.current) barRef.current.style.transform = `scaleX(${Math.min(1, s.r / RACE)})`;

    const ph = s.p < HERO_END * 0.3 ? "hero" : s.p < HERO_END * 0.65 ? "marks" : s.r <= 0.05 ? "set" : s.r < 10 ? "go" : "run";
    // The music's gate hit lands as you run through a gate.
    musicRef.current?.update({ phase: ph, stop: s.gate ?? s.stop, finalTime: s.finalTime, speed: s.speed });

    if (s.finalTime != null && !lockRef.current) {
      lockRef.current = true;
      setLocked(true);
      once("finish", "Finished", { seconds: Math.round(s.finalTime * 100) / 100, worldRecord: s.finalTime < WORLD_RECORD });
    }
    const m = seen.current;
    const prevPhase = m.phase;
    if (ph !== m.phase) setPhase((m.phase = ph));
    if ((ph === "go" || ph === "run") && prevPhase !== "go" && prevPhase !== "run") once("start", "Race started");
    if (s.gate != null && s.gate !== m.gate) {
      if (s.gate > (m.gate ?? -1) && s.gate >= 0) {
        buzz(s.gate === FINISH ? [40, 60, 40, 60, 120] : 18);
        if (s.gate !== FINISH) once(`gate-${s.gate}`, "Gate passed", { gate: STOPS[s.gate].id });
      }
      m.gate = s.gate;
    }
    if (s.stop !== m.stop) {
      setStop((m.stop = s.stop));
      setMore(false);
    }
    if (ph === "go" && prevPhase === "set") buzz(60);
    if (s.finalTime !== m.final) setFinalTime((m.final = s.finalTime));
  }, []);

  // Analytics: every link that leaves the page (email, resume, socials, the
  // company links in the cards), named by where it goes and where it sat.
  useEffect(() => {
    const onClick = (e) => {
      const a = e.target.closest?.("a[href]");
      if (!a) return;
      const href = a.getAttribute("href");
      if (href.startsWith("#")) return;
      let link;
      if (href.startsWith("mailto:")) link = "email";
      else if (href === "/resume") link = "resume";
      else {
        try {
          link = new URL(href, location.href).hostname.replace(/^www\./, "");
        } catch {
          return;
        }
      }
      const where = a.closest("[data-stop]")?.dataset.stop ?? "page";
      track("Link clicked", { link, where });
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  // Music: browsers need a click or key press before audio can play. Unless
  // the visitor turned it off before, the first one starts the soundtrack.
  useEffect(() => {
    const music = createSoundtrack();
    musicRef.current = music;
    let off = false;
    try {
      off = localStorage.getItem("iq.sound") === "off";
    } catch {}
    const arm = (e) => {
      if (e.target?.closest?.("[data-sound-toggle]")) return;
      disarm();
      music.enable();
      setSound(true);
    };
    const disarm = () => {
      window.removeEventListener("pointerdown", arm);
      window.removeEventListener("keydown", arm);
    };
    if (!off) {
      window.addEventListener("pointerdown", arm);
      window.addEventListener("keydown", arm);
    }
    music.disarm = disarm;
    return () => {
      disarm();
      music.dispose();
      musicRef.current = null;
    };
  }, []);

  const toggleSound = (e) => {
    // Let go of focus, or the next space bar press would hit this button
    // again (toggling mute) instead of running to the next stop.
    e?.currentTarget?.blur();
    const music = musicRef.current;
    if (!music) return;
    music.disarm();
    const on = !music.enabled;
    if (on) music.enable();
    else music.disable();
    setSound(on);
    try {
      localStorage.setItem("iq.sound", on ? "on" : "off");
    } catch {}
  };

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const progress = () => window.scrollY / scrollMax();
    let api = null;
    let cancelled = false;

    // The stadium draws its banners with the page's fonts, so wait for them.
    const css = getComputedStyle(document.documentElement);
    const faces = [`italic 800 40px ${css.getPropertyValue("--font-display")}`, `700 40px ${css.getPropertyValue("--font-mono")}`];
    Promise.all([import("./scene"), ...faces.map((f) => document.fonts.load(f).catch(() => null))])
      .then(([{ createStadium }]) => {
        if (cancelled) return;
        try {
          api = createStadium(canvasRef.current, { onFrame, reducedMotion: reduced });
          apiRef.current = api;
          api.snap(progress());
          setReady(true);
        } catch {
          setWebgl(false);
        }
      })
      .catch(() => setWebgl(false));

    const onScroll = () => {
      // Scroll bar or touch can still drag back past the line: hold it there.
      if (lockRef.current && window.scrollY < lockFloor() - 1) {
        window.scrollTo(0, lockFloor());
        return;
      }
      api?.setTarget(progress());
      // Without WebGL there is no frame loop, so the overlay follows scroll.
      if (!api) {
        const p = progress();
        const r = distanceAt(p);
        onFrame({ p, r, speed: 0, elapsed: null, finalTime: null, stop: stopAt(r), gate: gateAt(r) });
      }
    };
    // Every visit starts in the blocks: no restoring last scroll position.
    if ("scrollRestoration" in history) history.scrollRestoration = "manual";
    window.scrollTo(0, 0);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);

    // One step along the BEATS, from the keys or the Run button. Steps from
    // where we last stepped to, not from the camera: it trails the scroll,
    // so mid-run it can still be behind where we're headed. After free
    // scrolling, steps from the scroll position.
    const step = (dir) => {
      let to;
      if (navRef.current != null) {
        to = navRef.current + dir;
      } else {
        const p = window.scrollY / scrollMax();
        to = dir > 0 ? BEATS.findIndex((b) => b.p > p + 0.002) : BEATS.findLastIndex((b) => b.p < p - 0.002);
      }
      if (to < 0 || to >= BEATS.length) return;
      if (lockRef.current && BEATS[to].p < stopProgress(FINISH)) return;
      navRef.current = to;
      runTo(BEATS[to].p);
    };
    // The Run button keeps the same pace as holding a key: one beat every
    // 0.8s. A tap that comes sooner waits its turn (only one waits), so fast
    // tapping doesn't race ahead of what you can see.
    let pending = null;
    stepRef.current = (dir) => {
      const wait = 800 - (performance.now() - lastStepRef.current);
      if (wait <= 0) {
        lastStepRef.current = performance.now();
        step(dir);
        return;
      }
      if (pending) return;
      pending = setTimeout(() => {
        pending = null;
        lastStepRef.current = performance.now();
        step(dir);
      }, wait);
    };

    // Arrow keys and space step through the race.
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const el = document.activeElement;
      const onControl = (el?.tagName === "BUTTON" || el?.tagName === "A" || el?.tagName === "INPUT") && !el.closest("[data-sound-toggle]");
      if (onControl && (e.key === " " || el.tagName === "INPUT")) return;
      el?.closest?.("[data-sound-toggle]")?.blur();
      // Up is "run ahead" on a track, so up and right go forward.
      const nextKeys = ["ArrowUp", "ArrowRight", "PageDown", " "];
      const prevKeys = ["ArrowDown", "ArrowLeft", "PageUp"];
      const forward = nextKeys.includes(e.key) && !e.shiftKey;
      const back = prevKeys.includes(e.key) || (e.key === " " && e.shiftKey);
      if (!forward && !back) return;
      e.preventDefault();
      // Holding a key auto-repeats ~30 times a second: take one step per
      // beat instead, so you can still see each one go by.
      const now = performance.now();
      if (e.repeat && now - lastStepRef.current < 800) return;
      lastStepRef.current = now;
      step(forward ? 1 : -1);
    };
    // Free scrolling hands control back to the scroll position. After the
    // finish, scrolling up does nothing.
    const forget = (e) => {
      if (lockRef.current && e.deltaY < 0 && window.scrollY <= lockFloor() + 2) {
        e.preventDefault();
        return;
      }
      navRef.current = null;
    };
    window.addEventListener("wheel", forget, { passive: false });
    // Touch screens don't scroll: swiping was hard to judge, so the Run
    // button moves you instead. Only an opened card's "More" text scrolls.
    const noSwipe = (e) => {
      if (!e.target.closest?.(".card.more")) e.preventDefault();
    };
    window.addEventListener("touchmove", noSwipe, { passive: false });
    window.addEventListener("keydown", onKey);

    return () => {
      cancelled = true;
      clearTimeout(pending);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("wheel", forget);
      window.removeEventListener("touchmove", noSwipe);
      api?.dispose();
    };
  }, [onFrame]);

  const finished = stop === FINISH;
  const jumpTo = (i) => {
    if (lockRef.current && i < STOPS.length - 1) return;
    navRef.current = beatOf(i);
    runTo(stopProgress(i));
  };
  // A fresh lap: straight back to the blocks, with a new clock.
  const runItBack = () => {
    track("Ran it back");
    sent.current.clear();
    lockRef.current = false;
    setLocked(false);
    navRef.current = 0;
    runTo(0, false);
    apiRef.current?.snap(0);
  };

  return (
    <div className={`stage${webgl ? "" : " no-webgl"}${ready ? " ready" : ""}${finished ? " finished" : ""}`} data-phase={phase}>
      <canvas ref={canvasRef} className="world" aria-hidden="true" />
      <div className="vignette" aria-hidden="true" />

      {/* ----------------------------------------------------- HUD */}
      <header className="hud">
        <a className="brand" href="#top" onClick={(e) => (e.preventDefault(), locked ? runItBack() : jumpTo(-1))}>
          <span className="mark">IQ</span>
          <span className="brand-name">Ira Quint</span>
        </a>
        <button type="button" className={`sound${sound ? " on" : ""}`} data-sound-toggle onClick={toggleSound} aria-pressed={sound} aria-label={sound ? "Mute music" : "Play music"}>
          <Icon name={sound ? "sound" : "muted"} />
          <span className="eq" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
          </span>
        </button>
        <div className="readouts" aria-hidden="true">
          <div className="readout time">
            <span className="lbl">Time</span>
            <span className="val" ref={timeRef}>
              00.00
            </span>
          </div>
          <div className="readout">
            <span className="lbl">Dist</span>
            <span className="val">
              <span ref={distRef}>000</span>
              <small>m</small>
            </span>
          </div>
          <div className="readout pace">
            <span className="lbl">Pace</span>
            <span className="val">
              <span ref={speedRef}>0.0</span>
              <small>m/s</small>
            </span>
          </div>
        </div>
      </header>

      <nav className="map" aria-label="Splits">
        <svg viewBox="-88 -48 176 96" role="presentation">
          <path d={MAP_PATH} className="map-track" />
          {STOPS.map((s, i) => {
            const [x, z] = mapPoint(s.at);
            return (
              <g key={s.id} className={`map-stop${i <= stop ? " passed" : ""}`}>
                <circle cx={x} cy={z} r={i === FINISH ? 4.2 : 3.2} />
              </g>
            );
          })}
          <circle ref={dotRef} className="map-dot" r="4.5" cx={mapPoint(0)[0]} cy={mapPoint(0)[1]} />
        </svg>
        <ol className="map-list">
          {STOPS.map((s, i) => (
            <li key={s.id}>
              <button type="button" className={i === stop ? "on" : ""} disabled={locked && i !== FINISH} onClick={() => jumpTo(i)}>
                <span className="num">{s.gate.num}</span>
                <span className="name">{s.gate.title}</span>
              </button>
            </li>
          ))}
        </ol>
        <div className="bar" aria-hidden="true">
          <span ref={barRef} />
        </div>
      </nav>

      {/* ----------------------------------------------------- hero + countdown */}
      <section className={`hero${phase === "hero" ? " on" : ""}`} inert={phase !== "hero"}>
        <p className="hero-kicker">Tonight · Lane 4 · 400m</p>
        <h1 className="hero-title">
          <span>Ira</span>
          <span className="outline">Quint</span>
        </h1>
        <p className="hero-sub">Product engineer in Washington, D.C. Builds zero-to-one software. Sprints for fun.</p>
        <button type="button" className="go-btn" onClick={() => jumpTo(0)}>
          <span className="on-mouse">Scroll to run</span>
          <span className="on-touch">Tap to run</span>
          <span className="chev" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
        </button>
        <p className="hero-hint">or press space</p>
        {/* Faded out, not removed, once sound is on: the first click anywhere
            turns the music on, and removing the pill re-centred the hero and
            pulled "Scroll to run" out from under the pointer mid-click. */}
        <button type="button" className={`sound-pill${sound ? " gone" : ""}`} data-sound-toggle onClick={toggleSound} inert={sound} aria-hidden={sound}>
          <Icon name="sound" size={16} /> Cue the 808s
        </button>
      </section>

      <div className="countdown" aria-live="polite">
        {phase === "marks" && <span key="marks">On your marks</span>}
        {phase === "set" && <span key="set">Set</span>}
        {phase === "go" && (
          <span key="go" className="go">
            Go!
          </span>
        )}
      </div>

      {/* ----------------------------------------------------- the splits */}
      <main className="cards">
        {STOPS.map((s, i) =>
          i === FINISH ? null : (
            <article key={s.id} data-stop={s.id} className={`card${i === stop ? " on" : ""}${s.photo ? " has-photo" : ""}${more ? " more" : ""}`} inert={i !== stop}>
              <p className="kicker">
                <span className="gate-num">{s.gate.num}</span>
                {s.kicker}
              </p>
              {s.photo && (
                <div className="photo">
                  <Image src="/assets/me-720.jpg" alt="Ira Quint, smiling, by a lake with mountains behind" width={720} height={720} priority />
                </div>
              )}
              <h2 className="title">{s.title}</h2>
              {s.role && <p className="role">{s.role}</p>}
              {s.stat && (
                <div className="stat">
                  <span className="big">{s.stat[0]}</span>
                  <span className="cap">{s.stat[1]}</span>
                </div>
              )}
              {s.stats && (
                <div className="stats">
                  {s.stats.map(([big, cap]) => (
                    <div key={big}>
                      <span className="big">{big}</span>
                      <span className="cap">{cap}</span>
                    </div>
                  ))}
                </div>
              )}
              {s.body && (
                <p className="body">
                  <Linked text={s.body} links={s.links} />
                </p>
              )}
              {s.bullets && (
                <ul className="bullets">
                  {s.bullets.map((b) => (
                    <li key={b}>{b}</li>
                  ))}
                </ul>
              )}
              {s.meta && (
                <ul className="meta">
                  {s.meta.map((m) => (
                    <li key={m}>{m}</li>
                  ))}
                </ul>
              )}
              {/* Phones show only the title until "More"; desktop shows all. */}
              {(s.bullets || s.meta || s.body || s.stat || s.stats || s.photo) && (
                <button type="button" className="more-btn" aria-expanded={more} onClick={() => setMore((v) => !v)}>
                  {more ? "Less" : "More"} <span aria-hidden="true">{more ? "−" : "+"}</span>
                </button>
              )}
              {s.cta && (
                <div className="ctas">
                  <a className="btn btn-lime" href={s.cta.href}>
                    <Icon name="email" /> {s.cta.label}
                  </a>
                  <a className="btn btn-ghost" href="/resume" target="_blank" rel="noopener">
                    <Icon name="resume" /> Resume
                  </a>
                </div>
              )}
            </article>
          ),
        )}

        {/* ----------------------------------------------------- finish */}
        <article data-stop="finish" className={`card finish${finished ? " on" : ""}`} inert={!finished}>
          <p className="kicker">
            <span className="gate-num">FIN</span>400m · Finish
          </p>
          <div className="finish-head">
            <div className="photo round">
              <Image src="/assets/me-720.jpg" alt="" width={720} height={720} />
            </div>
            <div>
              <h2 className="title">Finish.</h2>
              <p className="your-time">
                <span className="lbl">Your 400m</span>
                <span className="big">{formatTime(finalTime)}</span>
              </p>
              {finalTime != null && <p className="note">{finishNote(finalTime)}</p>}
            </div>
          </div>
          {/* The ask: you've run it, now get in touch. */}
          <p className="ask">{ASK}</p>
          <div className="ctas">
            <a className="btn btn-lime" href={`mailto:${EMAIL}`}>
              <Icon name="email" /> Email me
            </a>
            <a className="btn btn-ghost" href="/resume" target="_blank" rel="noopener">
              <Icon name="resume" /> Resume
            </a>
          </div>
          <ul className="links">
            {LINKS.filter((l) => l.id !== "email" && l.id !== "resume").map((l) => (
              <li key={l.id}>
                <a href={l.href} target={l.id === "email" ? undefined : "_blank"} rel="noopener" className={`link link-${l.id}`}>
                  <Icon name={l.id} />
                  <span className="link-label">{l.label}</span>
                  <span className="link-handle">{l.handle}</span>
                </a>
              </li>
            ))}
          </ul>
          <button type="button" className="again-link" onClick={runItBack}>
            ↺ Run it back
          </button>
        </article>
      </main>


      {/* Tap to advance: two taps per gate, like the arrow keys. */}
      <div className={`advance${phase !== "hero" && !finished ? " on" : ""}`} inert={phase === "hero" || finished}>
        <button type="button" className="advance-back" aria-label="Back" onClick={() => stepRef.current(-1)}>
          ‹
        </button>
        <button type="button" className="advance-go" onClick={() => stepRef.current(1)}>
          <span>{stop >= FINISH - 1 ? "To the line" : "Run"}</span>
          <span className="chev" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
        </button>
      </div>

      {/* The scroll track itself. Its height is the length of the race. */}
      <div className="runway" aria-hidden="true" />
    </div>
  );
}
