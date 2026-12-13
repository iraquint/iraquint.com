// The photo-finish quiz: questions about what's on the track, so the
// leaderboard rewards people who actually read it. Server-only: the answers
// never reach the browser. The correct choice is always first here; each run
// shuffles the order.
import "server-only";

const BANK = [
  { id: "heytaco-installs", prompt: "HeyTaco for Google Chat reached how many installs?", choices: ["10K+", "1K+", "100K+", "500"] },
  { id: "spanishdict-users", prompt: "When Ira led its redesign, SpanishDictionary.com had how many monthly users?", choices: ["5.5M", "550K", "55M", "1.2M"] },
  { id: "golf-shots", prompt: "How many shots have players taken in GOLF+ today?", choices: ["4B+", "40M", "400M", "10M"] },
  { id: "vertical", prompt: "What's Ira's vertical jump?", choices: ['31"', '24"', '36"', '28"'] },
  { id: "marathon", prompt: "Ira's Marine Corps Marathon time?", choices: ["3:38", "2:59", "4:12", "3:15"] },
  { id: "strider-load", prompt: "At Strider, image-heavy article loads went from about 15 seconds to…", choices: ["Under 1 second", "5 seconds", "8 seconds", "3 seconds"] },
  { id: "school", prompt: "Where did Ira study computer science?", choices: ["UVA", "Virginia Tech", "Georgetown", "Maryland"] },
  { id: "yoga", prompt: "Where does Ira teach yoga?", choices: ["Down Dog Yoga", "CorePower Yoga", "Equinox", "Solidcore"] },
  { id: "staple", prompt: "What's in Ira's boy kibble?", choices: ["Ground beef and rice", "Chicken and broccoli", "Salmon and quinoa", "Protein pancakes"] },
  { id: "squat", prompt: "Ira's back squat?", choices: ["315 × 5", "225 × 5", "405 × 1", "275 × 3"] },
  { id: "resource-center", prompt: "Resource Center 2.0 served how many enterprise customers?", choices: ["200+", "20+", "2,000+", "50+"] },
  { id: "series-c", prompt: "Which of these was a Series C company?", choices: ["Strider", "HeyTaco", "Curiosity Media", "GOLF+"] },
  { id: "gift-cards", prompt: "At launch, HeyTaco's Instant Gift Cards offered how many options?", choices: ["2,000+", "200", "20,000+", "500"] },
  { id: "archive", prompt: "Ira's HeyTaco archival system covered how many records?", choices: ["5M+", "500K", "50M+", "1M"] },
  { id: "lane", prompt: "Which lane did you just run in?", choices: ["4", "1", "8", "6"] },
  { id: "golf-role", prompt: "What did Ira build at GOLF+?", choices: ["The in-headset React UI", "The golf ball physics", "The iOS companion app", "The payments system"] },
  { id: "curiosity-redesign", prompt: "At Curiosity Media, Ira led a responsive redesign of…", choices: ["SpanishDictionary.com", "Duolingo", "Rosetta Stone", "Babbel"] },
];

const BY_ID = Object.fromEntries(BANK.map((q) => [q.id, q]));
export const QUIZ_LENGTH = 5;

function shuffle(a) {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
}

// A run's questions: which ones, and the order their choices are shown in.
export function pickQuestions(n = QUIZ_LENGTH) {
  return shuffle(BANK)
    .slice(0, n)
    .map((q) => ({ id: q.id, order: shuffle(q.choices.map((_, i) => i)) }));
}

// What the browser sees: prompt and shuffled choices, no answer.
export function publicQuestion({ id, order }) {
  const q = BY_ID[id];
  return { prompt: q.prompt, choices: order.map((i) => q.choices[i]) };
}

// `answers` are positions in the shuffled choices. Choice 0 is correct.
export function grade(questions, answers) {
  if (!Array.isArray(answers) || answers.length !== questions.length) return null;
  return questions.reduce((n, q, i) => n + (Number.isInteger(answers[i]) && q.order[answers[i]] === 0 ? 1 : 0), 0);
}

// Accuracy dominates; speed is a bonus, and only in proportion to accuracy,
// so flinging the scroll bar and guessing scores next to nothing.
export function scoreRun({ correct, total, raceTime, quizTime }) {
  const acc = correct / total;
  const raceBonus = Math.round(Math.max(0, 300 - raceTime) * acc);
  const quizBonus = Math.round(Math.max(0, 400 - quizTime * 8) * acc);
  return { score: correct * 1000 + raceBonus + quizBonus, raceBonus, quizBonus };
}
