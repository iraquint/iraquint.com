"use client";

import { useEffect, useRef, useState } from "react";
import { formatTime } from "./content";

// The photo finish and the leaderboard. After the line, five quick questions
// about what the runner passed; the server grades them, times them, and
// scores the run. Then three initials onto the board.
//
// Steps: intro → quiz → result → board. `view="board"` opens straight to
// the board (from the HUD trophy).

const post = (action, body) =>
  fetch(`/api/race/${action}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).then(async (r) => {
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || "Something went wrong.");
    return data;
  });

export default function Board({ open, view, getRunId, onClose, onBoard }) {
  const [step, setStep] = useState("intro");
  const [questions, setQuestions] = useState([]);
  const [answers, setAnswers] = useState([]);
  const [result, setResult] = useState(null);
  const [initials, setInitials] = useState("");
  const [rows, setRows] = useState(null);
  const [mine, setMine] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [quizStart, setQuizStart] = useState(0);
  const [tick, setTick] = useState(0);
  const idRef = useRef(null);
  const inputRef = useRef(null);

  // A new race (or opening the board from the HUD) starts over.
  useEffect(() => {
    if (!open) return;
    if (view === "board") {
      setStep("board");
      loadBoard();
    } else if (step === "board" && !result) setStep("intro");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, view]);

  // Live quiz clock.
  useEffect(() => {
    if (step !== "quiz") return;
    const t = setInterval(() => setTick((n) => n + 1), 100);
    return () => clearInterval(t);
  }, [step]);

  useEffect(() => {
    if (step === "result" && result?.eligible) inputRef.current?.focus();
  }, [step, result]);

  async function loadBoard() {
    try {
      const data = await fetch("/api/leaderboard").then((r) => r.json());
      setRows(data.top);
      onBoard?.(data.top);
    } catch {
      setRows([]);
    }
  }

  async function begin() {
    setBusy(true);
    setError("");
    try {
      const id = await getRunId();
      if (!id) throw new Error("This run wasn't timed. Run it back to get on the board.");
      idRef.current = id;
      const data = await post("quiz", { id });
      setQuestions(data.questions);
      setAnswers([]);
      setQuizStart(performance.now());
      setStep("quiz");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function choose(i) {
    const next = [...answers, i];
    setAnswers(next);
    if (next.length < questions.length) return;
    setBusy(true);
    try {
      const data = await post("answer", { id: idRef.current, answers: next });
      setResult(data);
      setStep("result");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function save(e) {
    e.preventDefault();
    if (!/^[A-Z]{3}$/.test(initials)) return setError("Three letters, A to Z.");
    setBusy(true);
    setError("");
    try {
      const data = await post("save", { id: idRef.current, initials });
      setRows(data.top);
      setMine({ id: data.id, rank: data.rank });
      onBoard?.(data.top);
      setStep("board");
    } catch (e2) {
      setError(e2.message);
    } finally {
      setBusy(false);
    }
  }

  const q = questions[answers.length];
  const quizSecs = step === "quiz" ? (performance.now() - quizStart) / 1000 : 0;
  void tick;

  return (
    <aside className={`board${open ? " on" : ""}`} inert={!open} aria-label="Leaderboard">
      <div className="board-head">
        <p className="kicker">
          <span className="gate-num">PF</span>
          {step === "board" ? "Leaderboard · Top 10" : "Photo finish"}
        </p>
        <button type="button" className="board-x" onClick={onClose} aria-label="Close">
          ×
        </button>
      </div>

      {step === "intro" && (
        <div className="board-body">
          <h2 className="title">Make it count.</h2>
          <p className="body">Your time's in. Now earn your spot on the leaderboard: five questions about what you just ran past. The clock starts when you do.</p>
          {/* Mirrors scoreRun in lib/quiz.js. */}
          <dl className="formula" aria-label="How the score works">
            <dt>Score</dt>
            <dd>
              <b>correct</b> × 1,000
            </dd>
            <dt>+</dt>
            <dd>
              (300 − <b>race secs</b>) × <b>accuracy</b>
            </dd>
            <dt>+</dt>
            <dd>
              (400 − 8 × <b>quiz secs</b>) × <b>accuracy</b>
            </dd>
          </dl>
          <p className="formula-note">Right answers carry it. Speed only pays if you're right, and bonuses never go below zero.</p>
          <div className="ctas">
            <button type="button" className="btn btn-lime" onClick={begin} disabled={busy}>
              {busy ? "Loading…" : "Go for the board"}
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                setStep("board");
                loadBoard();
              }}
            >
              Just look
            </button>
          </div>
        </div>
      )}

      {step === "quiz" && q && (
        <div className="board-body">
          <div className="quiz-meta">
            <span>
              {answers.length + 1} / {questions.length}
            </span>
            <span className="quiz-clock">{formatTime(quizSecs)}</span>
          </div>
          <div className="quiz-bar">
            <span style={{ transform: `scaleX(${answers.length / questions.length})` }} />
          </div>
          <h2 className="quiz-q" key={answers.length}>
            {q.prompt}
          </h2>
          <div className="quiz-choices" key={`c${answers.length}`}>
            {q.choices.map((c, i) => (
              <button type="button" key={c} className="choice" onClick={() => choose(i)} disabled={busy}>
                <span className="choice-key">{"ABCD"[i]}</span>
                {c}
              </button>
            ))}
          </div>
        </div>
      )}

      {step === "result" && result && (
        <div className="board-body">
          <p className="score">
            <span className="lbl">Score</span>
            <span className="big">{result.score.toLocaleString()}</span>
          </p>
          <dl className="breakdown">
            <div>
              <dt>Correct</dt>
              <dd>
                {result.correct} / {result.total} <small>× 1,000</small>
              </dd>
            </div>
            <div>
              <dt>Race {formatTime(result.raceTime)}</dt>
              <dd>+{result.raceBonus}</dd>
            </div>
            <div>
              <dt>Quiz {formatTime(result.quizTime)}</dt>
              <dd>+{result.quizBonus}</dd>
            </div>
          </dl>
          {result.eligible ? (
            <form className="initials" onSubmit={save}>
              <label htmlFor="initials">
                That&apos;s <strong>#{result.rank}</strong>. Sign it.
              </label>
              <div className="initials-row">
                <input
                  id="initials"
                  ref={inputRef}
                  value={initials}
                  onChange={(e) => setInitials(e.target.value.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 3))}
                  maxLength={3}
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  placeholder="AAA"
                  aria-describedby="initials-hint"
                />
                <button type="submit" className="btn btn-lime" disabled={busy || initials.length !== 3}>
                  {busy ? "Saving…" : "Save"}
                </button>
              </div>
              <p id="initials-hint" className="hint">
                Three letters, arcade style.
              </p>
            </form>
          ) : (
            <p className="body">{result.correct === 0 ? "Zero for five. Did you even look? Run it back and read the splits." : "Too quick to be human. This one stays off the board."}</p>
          )}
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              setStep("board");
              loadBoard();
            }}
          >
            See the board
          </button>
        </div>
      )}

      {step === "board" && (
        <div className="board-body">
          {rows == null ? (
            <p className="body">Loading…</p>
          ) : rows.length === 0 ? (
            <p className="body">Nobody yet. The track is yours.</p>
          ) : (
            <ol className="rows">
              {rows.map((r, i) => (
                <li key={r.id ?? i} className={r.id && r.id === mine?.id ? "me" : ""}>
                  <span className="rank">{String(i + 1).padStart(2, "0")}</span>
                  <span className="ini">{r.initials}</span>
                  <span className="pts">{r.score.toLocaleString()}</span>
                  <span className="sub">
                    {r.correct}/{r.total} · {formatTime(r.raceTime)}
                  </span>
                </li>
              ))}
            </ol>
          )}
          {mine && mine.rank > 10 && <p className="hint">You&apos;re #{mine.rank}. Run it back to climb.</p>}
        </div>
      )}

      {error && <p className="board-error">{error}</p>}
    </aside>
  );
}
