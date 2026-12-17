// Everything the visitor reads on the run. The 3D scene and the overlay both
// read from here, so a copy change is one edit.
//
// `at` is how far into the 400m each stop sits. The gate over the track, the
// card on screen and the jumbotron all switch when the runner reaches it.

export const EMAIL = "ira.j.quint@gmail.com";

export const LINKS = [
  { id: "instagram", label: "Instagram", handle: "@ira.does.things", href: "https://instagram.com/ira.does.things" },
  { id: "x", label: "X", handle: "@ira_quint", href: "https://x.com/ira_quint" },
  { id: "linkedin", label: "LinkedIn", handle: "in/iraquint", href: "https://www.linkedin.com/in/iraquint/" },
  { id: "github", label: "GitHub", handle: "iraquint", href: "https://github.com/iraquint" },
  { id: "resume", label: "Resume", handle: "PDF", href: "/resume" },
  { id: "email", label: "Email", handle: EMAIL, href: `mailto:${EMAIL}` },
];

// The finish card's ask, once you've crossed the line.
export const ASK = "Building something from zero? I like ambiguous customer problems and the zero-to-one work of solving them. Let's talk.";

export const STOPS = [
  {
    id: "intro",
    // Far enough out that the first stop, 14m short of it, frames the gate.
    at: 18,
    gate: { num: "00", label: "Lane 4", title: "Hi, I'm Ira" },
    screen: { kind: "photo", title: "IRA QUINT", sub: "NOW RUNNING · LANE 4" },
    kicker: "Lane 4 · Washington, D.C.",
    title: "Hi, I'm Ira.",
    // Phones, collapsed: the story in one line.
    hook: ["7+ yrs", "building zero-to-one at startups"],
    photo: true,
    body: "Full-stack product engineer. 7+ years at startups, from bootstrapped to Series C. I talk to users, design the flow, ship the software, and stay on for the customer relationship.",
    meta: ["BA Computer Science, UVA '18", "Claude Code · TypeScript · React · Node · Python · Postgres · Redis · AWS"],
  },
  {
    id: "curiosity",
    at: 75,
    gate: { num: "01", label: "2018 – 2021", title: "Curiosity Media", logo: "/assets/logos/spanishdict.svg" },
    screen: { kind: "stat", big: "5.5M", label: "MONTHLY USERS", title: "CURIOSITY MEDIA" },
    kicker: "Split 01 · 2018 – 2021",
    title: "Curiosity Media",
    hook: ["5.5M", "monthly users on SpanishDict"],
    role: "Software Engineer · Bootstrapped · D.C.",
    stat: ["5.5M", "monthly users on SpanishDictionary.com"],
    bullets: [
      "Led the site-wide responsive redesign of SpanishDictionary.com and inglés.com",
      "Shipped interactive video grammar lessons with exercises and progress tracking",
      "Built a conjugation drill for practicing verbs by category, tense, and pronoun",
    ],
  },
  {
    id: "golf",
    at: 135,
    gate: { num: "02", label: "2022 – 2024", title: "GOLF+", logo: "/assets/logos/golfplus.svg" },
    screen: { kind: "stat", big: "1B+", label: "SHOTS WHILE I WAS THERE · 4B+ TODAY", title: "GOLF+" },
    kicker: "Split 02 · 2022 – 2024",
    title: "GOLF+",
    hook: ["1B+", "shots taken in VR golf"],
    role: "UI Engineer · Seed – Series A · Remote",
    stat: ["1B+", "shots taken while I was there. 4B+ today."],
    bullets: [
      "Owned the in-headset React UI: weekly challenges, tournaments, progression, animations, profiles, and stats",
      "Built a crash-diagnostics pipeline from headset to S3, so the whole team could triage",
    ],
  },
  {
    id: "heytaco",
    at: 195,
    gate: { num: "03", label: "2024 – 2025", title: "HeyTaco", logo: "/assets/logos/heytaco.png", logoIcon: 0.25 },
    screen: { kind: "stat", big: "10K+", label: "INSTALLS · ZERO TO ONE", title: "HEYTACO" },
    kicker: "Split 03 · 2024 – 2025",
    title: "HeyTaco",
    hook: ["10K+", "installs, built zero to one"],
    role: "Software Engineer · Bootstrapped · D.C.",
    stat: ["10K+", "Google Chat installs, built zero to one"],
    bullets: [
      "Launched Instant Gift Cards: 2,000+ options at launch (3,100+ now), secure payments, automatic delivery",
      "Got Microsoft Teams loads under a second with PostgreSQL tuning and pagination",
      "Archived 5M+ records spanning eight years, unlocking SOC 2 enterprise deals",
    ],
  },
  {
    id: "strider",
    at: 255,
    gate: { num: "04", label: "2025 – 2026", title: "Strider", logo: "/assets/logos/strider.svg" },
    screen: { kind: "stat", big: "15s → <1s", label: "ARTICLE LOAD TIME", title: "STRIDER" },
    kicker: "Split 04 · 2025 – 2026",
    title: "Strider Technologies",
    hook: ["15s → <1s", "article load time"],
    role: "Software Engineer · Series C · Tysons Corner, VA",
    stat: ["15s → <1s", "article loads, after S3 and Redis"],
    bullets: [
      "Architected Resource Center 2.0, an intelligence hub for 200+ enterprise customers",
      "Built a Resources API and a daily Jira sync that gives an LLM support agent current context",
    ],
  },
  {
    id: "offclock",
    at: 320,
    gate: { num: "05", label: "Off the clock", title: "Still running" },
    screen: { kind: "stat", big: "31\"", label: "VERTICAL · GOAL: DUNK", title: "OFF THE CLOCK" },
    kicker: "Split 05 · Off the clock",
    title: "Still running.",
    hook: ["31\"", "vertical, chasing a dunk"],
    stats: [
      ["31\"", "Vertical. Goal: dunk."],
      ["3:38", "Marine Corps Marathon"],
      ["315×5", "Back squat"],
    ],
    body: "Teaching at Down Dog Yoga, cooking ground beef and rice (boy kibble 🚀), and talking to startups in the DMV.",
    links: { "Down Dog Yoga": "https://www.downdogyoga.com/" },
  },
  {
    id: "finish",
    at: 400,
    gate: { num: "FIN", label: "400m", title: "Finish" },
    screen: { kind: "finish" },
    kicker: "400m · Finish",
    title: "Finish.",
  },
];

// How the scroll bar maps onto the race. Before HERO_END is the aerial shot
// and the countdown; FINISH_AT is where the runner crosses the line; the last
// stretch is the cooldown past it.
export const HERO_END = 0.04;
export const FINISH_AT = 0.95;
export const RACE = 400;
// The cooldown past the line: a short jog, well short of the first gate.
export const OVERRUN = 8;

export function distanceAt(p) {
  if (p <= HERO_END) return 0;
  if (p <= FINISH_AT) return ((p - HERO_END) / (FINISH_AT - HERO_END)) * RACE;
  const k = (p - FINISH_AT) / (1 - FINISH_AT);
  return RACE + OVERRUN * (1 - (1 - k) * (1 - k));
}

export function progressAt(r) {
  return HERO_END + (Math.min(r, RACE) / RACE) * (FINISH_AT - HERO_END);
}

// The stop on screen at distance r: the last one the runner has reached.
// -1 means still in the blocks.
// Each stop is where you pull up, a little short of its gate, so the gate
// and its logo are in view while you read the card. The next step carries
// you through it. The finish is the line itself.
export const GATE_LEAD = 14;
export const stopMark = (s) => (s.id === "finish" ? s.at : Math.max(2, s.at - GATE_LEAD));

// The card showing at distance r: the last stop you've pulled up to.
export function stopAt(r) {
  let i = -1;
  for (let k = 0; k < STOPS.length; k++) if (r >= Math.max(0.5, stopMark(STOPS[k]) - 2)) i = k;
  return i;
}

// The last gate you've run through.
export function gateAt(r) {
  let i = -1;
  for (let k = 0; k < STOPS.length; k++) if (r >= STOPS[k].at) i = k;
  return i;
}

export const WORLD_RECORD = 43.03;

export function formatTime(s) {
  if (s == null) return "00.00";
  if (s < 60) return s.toFixed(2).padStart(5, "0");
  const m = Math.floor(s / 60);
  return `${m}:${(s - m * 60).toFixed(2).padStart(5, "0")}`;
}

// One line under the visitor's time, on the jumbotron and the finish card.
export function finishNote(s) {
  if (s < WORLD_RECORD) {
    const by = (WORLD_RECORD - s).toFixed(2);
    return `World record, by ${by} seconds. Wayde van Niekerk is shaking in his boots.`;
  }
  if (s < 60) return "Under a minute. Respect.";
  return "Took the scenic route. Respect.";
}
