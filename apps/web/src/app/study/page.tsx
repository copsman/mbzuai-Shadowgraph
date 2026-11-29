"use client";

import { useState } from "react";
import { ORDERS, STUDY_TASKS } from "@sg/core/study";

const SUS_ITEMS = [
  "I think that I would like to use this tool frequently.",
  "I found the tool unnecessarily complex.",
  "I thought the tool was easy to use.",
  "I think that I would need the support of a technical person to be able to use this tool.",
  "I found the various functions in this tool were well integrated.",
  "I thought there was too much inconsistency in this tool.",
  "I would imagine that most people would learn to use this tool very quickly.",
  "I found the tool very cumbersome to use.",
  "I felt very confident using the tool.",
  "I needed to learn a lot of things before I could get going with this tool.",
];

async function send(body: unknown) {
  await fetch("/api/study", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

/** Facilitator page for the user study: counterbalanced blocks, server-side timing, SUS after each block. */
export default function StudyPage() {
  const [participant, setParticipant] = useState("");
  const [started, setStarted] = useState(false);
  const [block, setBlock] = useState(0);
  const [active, setActive] = useState<string | null>(null);
  const [done, setDone] = useState<Record<string, boolean>>({});
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [sus, setSus] = useState<number[]>(Array(10).fill(0));
  const [susDone, setSusDone] = useState<Record<number, boolean>>({});

  const n = Number(participant.slice(1));
  const order = ORDERS[(Math.max(1, n) - 1) % 4]!;
  if (!started)
    return (
      <div className="panel" style={{ maxWidth: 640 }}>
        <h1>User study (facilitator)</h1>
        <p className="small">
          Follow docs/user-study-protocol.md. Enter the participant code (P1, P2, …). The order of
          tools and task sets is assigned automatically (Latin square). Only real participants are
          recorded here.
        </p>
        <input
          type="text"
          value={participant}
          onChange={(e) => setParticipant(e.target.value.toUpperCase())}
          placeholder="P1"
          aria-label="participant"
        />
        <button
          style={{ marginLeft: 8 }}
          disabled={!/^P\d{1,2}$/.test(participant)}
          onClick={() => setStarted(true)}
        >
          Start session
        </button>
      </div>
    );
  const current = order[block];
  if (!current)
    return (
      <div className="panel">
        <h1>Session complete</h1>
        <p>Thank you. Data for {participant} has been recorded.</p>
      </div>
    );
  const tasks = STUDY_TASKS.filter((t) => t.set === current.set);
  const allDone = tasks.every((t) => done[t.id]);
  return (
    <>
      <h1>
        {participant} · block {block + 1} of 2 · tool:{" "}
        {current.condition === "shadowgraph" ? "Shadowgraph" : "metadata spreadsheet"}
      </h1>
      <p className="note">
        {current.condition === "shadowgraph"
          ? "Use only Shadowgraph (open it in a second tab: search, file pages, people pages, graph, Ask)."
          : "Use only the spreadsheet (data/study/metadata.csv opened in Excel or Google Sheets: sort, filter, find)."}
      </p>
      {tasks.map((t) => (
        <div key={t.id} className="panel" style={{ marginBottom: 10 }}>
          <p>
            <b>Task {t.id}.</b> {t.prompt}
          </p>
          {done[t.id] ? (
            <span className="tag good">submitted</span>
          ) : active === t.id ? (
            <>
              <textarea
                value={answers[t.id] ?? ""}
                onChange={(e) => setAnswers({ ...answers, [t.id]: e.target.value })}
                placeholder="File names, separated by commas"
                aria-label={`answer ${t.id}`}
              />
              <button
                onClick={async () => {
                  await send({
                    type: "finish",
                    participant,
                    task: t.id,
                    answer: answers[t.id] ?? "",
                  });
                  setDone({ ...done, [t.id]: true });
                  setActive(null);
                }}
              >
                Submit answer (stops timer)
              </button>
            </>
          ) : (
            <button
              disabled={active !== null}
              onClick={async () => {
                await send({
                  type: "start",
                  participant,
                  condition: current.condition,
                  set: current.set,
                  task: t.id,
                });
                setActive(t.id);
              }}
            >
              Start task (starts timer)
            </button>
          )}
        </div>
      ))}
      {allDone && !susDone[block] ? (
        <div className="panel">
          <h2 style={{ marginTop: 0 }}>
            Questionnaire about the tool you just used (1 = strongly disagree, 5 = strongly agree)
          </h2>
          <table>
            <tbody>
              {SUS_ITEMS.map((q, i) => (
                <tr key={i}>
                  <td className="small">
                    {i + 1}. {q}
                  </td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    {[1, 2, 3, 4, 5].map((v) => (
                      <label key={v} style={{ marginRight: 6 }}>
                        <input
                          type="radio"
                          name={`sus${i}`}
                          checked={sus[i] === v}
                          onChange={() => setSus(sus.map((x, j) => (j === i ? v : x)))}
                        />
                        {v}
                      </label>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <button
            disabled={sus.some((x) => x === 0)}
            onClick={async () => {
              await send({ type: "sus", participant, condition: current.condition, answers: sus });
              setSusDone({ ...susDone, [block]: true });
              setSus(Array(10).fill(0));
              setBlock(block + 1);
              setDone({});
            }}
          >
            Submit questionnaire and continue
          </button>
        </div>
      ) : null}
    </>
  );
}
