import { NextResponse } from "next/server";
import { pickQuestions, publicQuestion, grade, scoreRun } from "@/lib/quiz";
import { getRun, putRun, addEntry, top, rankOf } from "@/lib/store";

// A ranked race, timed by the server so the browser can't fake it:
//
//   start   the runner leaves the blocks          → { id }
//   finish  the runner crosses the line           → { raceTime }
//   quiz    the visitor opens the photo finish    → { questions }
//   answer  all answers at once                   → { score, correct, rank, … }
//   save    three initials onto the board         → { rank, top }

const MIN_QUIZ_SECONDS = 4; // five questions faster than this is a script

// Three letters can still spell something; keep the obvious ones off a
// public homepage.
const BLOCKED = new Set(["ASS", "FUK", "FUC", "FCK", "FKU", "CUM", "DIK", "DIC", "COK", "KKK", "NIG", "FAG", "SEX", "TIT", "CNT", "JIZ", "PUS", "VAG", "NAZ", "SHT", "XXX"]);

const json = (data, status = 200) => NextResponse.json(data, { status });
const secs = (ms) => Math.round(ms / 10) / 100;

export async function POST(req, { params }) {
  const { action } = await params;
  const body = await req.json().catch(() => ({}));

  if (action === "start") {
    const id = crypto.randomUUID();
    await putRun(id, { startedAt: Date.now(), questions: pickQuestions() });
    return json({ id });
  }

  const run = await getRun(body.id);
  if (!run) return json({ error: "Run not found or expired." }, 404);

  if (action === "finish") {
    if (!run.finishedAt) {
      run.finishedAt = Date.now();
      await putRun(body.id, run);
    }
    return json({ raceTime: secs(run.finishedAt - run.startedAt) });
  }

  if (action === "quiz") {
    if (!run.finishedAt) return json({ error: "Finish the race first." }, 409);
    if (!run.quizAt) {
      run.quizAt = Date.now();
      await putRun(body.id, run);
    }
    return json({ questions: run.questions.map(publicQuestion) });
  }

  if (action === "answer") {
    if (!run.quizAt) return json({ error: "Open the quiz first." }, 409);
    if (!run.result) {
      const correct = grade(run.questions, body.answers);
      if (correct == null) return json({ error: "Answer every question." }, 400);
      const raceTime = secs(run.finishedAt - run.startedAt);
      const quizTime = secs(Date.now() - run.quizAt);
      run.result = { correct, total: run.questions.length, raceTime, quizTime, ...scoreRun({ correct, total: run.questions.length, raceTime, quizTime }) };
      run.result.eligible = quizTime >= MIN_QUIZ_SECONDS && correct > 0;
      await putRun(body.id, run);
    }
    return json({ ...run.result, rank: await rankOf(run.result.score) });
  }

  if (action === "save") {
    const initials = String(body.initials || "").toUpperCase();
    if (!/^[A-Z]{3}$/.test(initials)) return json({ error: "Three letters, A to Z." }, 400);
    if (BLOCKED.has(initials)) return json({ error: "Pick different initials." }, 400);
    if (!run.result) return json({ error: "Answer the quiz first." }, 409);
    if (!run.result.eligible) return json({ error: "This run can't go on the board." }, 403);
    if (!run.saved) {
      const { score, correct, total, raceTime, quizTime } = run.result;
      await addEntry(body.id, { initials, score, correct, total, raceTime, quizTime, at: Date.now() });
      run.saved = true;
      await putRun(body.id, run);
    }
    return json({ rank: await rankOf(run.result.score), top: await top(10), id: body.id });
  }

  return json({ error: "Unknown action." }, 404);
}
