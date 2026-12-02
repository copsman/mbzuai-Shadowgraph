"use client";

import { useState } from "react";
import { CheckCircle2, Play, Timer } from "lucide-react";
import { ORDERS, STUDY_TASKS } from "@sg/core/study";
import { PageHeader } from "@/components/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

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
      <>
        <PageHeader
          title="User study (facilitator)"
          description="Follow docs/user-study-protocol.md. The order of tools and task sets is assigned automatically (Latin square). Only real participants are recorded here."
        />
        <Card className="max-w-xl py-4">
          <CardContent className="px-4">
            <form
              className="flex flex-col gap-3 sm:flex-row sm:items-end"
              onSubmit={(e) => {
                e.preventDefault();
                if (/^P\d{1,2}$/.test(participant)) setStarted(true);
              }}
            >
              <div className="grid flex-1 gap-1.5">
                <Label htmlFor="participant">Participant code</Label>
                <Input
                  id="participant"
                  value={participant}
                  onChange={(e) => setParticipant(e.target.value.toUpperCase())}
                  placeholder="P1"
                  aria-label="participant"
                  autoComplete="off"
                />
              </div>
              <Button type="submit" disabled={!/^P\d{1,2}$/.test(participant)}>
                Start session
              </Button>
            </form>
          </CardContent>
        </Card>
      </>
    );
  const current = order[block];
  if (!current)
    return (
      <Card className="max-w-xl py-6">
        <CardContent className="flex items-center gap-3 px-6">
          <CheckCircle2 className="size-6 text-success" aria-hidden />
          <div>
            <h1 className="text-lg font-semibold">Session complete</h1>
            <p className="text-sm text-muted-foreground">
              Thank you. Data for {participant} has been recorded.
            </p>
          </div>
        </CardContent>
      </Card>
    );
  const tasks = STUDY_TASKS.filter((t) => t.set === current.set);
  const allDone = tasks.every((t) => done[t.id]);
  return (
    <>
      <PageHeader
        eyebrow={`${participant} · block ${block + 1} of 2`}
        title={`Tool: ${current.condition === "shadowgraph" ? "Shadowgraph" : "metadata spreadsheet"}`}
        description={
          current.condition === "shadowgraph"
            ? "Use only Shadowgraph (open it in a second tab: search, file pages, people pages, graph, Ask)."
            : "Use only the spreadsheet (data/study/metadata.csv opened in Excel or Google Sheets: sort, filter, find)."
        }
      />
      <div className="flex flex-col gap-3">
        {tasks.map((t) => (
          <Card key={t.id} className="gap-3 py-4">
            <CardHeader className="px-4">
              <CardTitle className="text-sm font-medium">
                <span className="mr-1 font-semibold">Task {t.id}.</span> {t.prompt}
              </CardTitle>
            </CardHeader>
            <CardContent className="px-4">
              {done[t.id] ? (
                <Badge variant="secondary">
                  <CheckCircle2 className="size-3.5" aria-hidden /> submitted
                </Badge>
              ) : active === t.id ? (
                <div className="flex flex-col gap-2">
                  <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Timer className="size-3.5" aria-hidden /> Timer running
                  </p>
                  <textarea
                    value={answers[t.id] ?? ""}
                    onChange={(e) => setAnswers({ ...answers, [t.id]: e.target.value })}
                    placeholder="File names, separated by commas"
                    aria-label={`answer ${t.id}`}
                    rows={3}
                    className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
                  />
                  <div>
                    <Button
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
                    </Button>
                  </div>
                </div>
              ) : (
                <Button
                  variant="outline"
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
                  <Play className="size-4" aria-hidden />
                  Start task (starts timer)
                </Button>
              )}
            </CardContent>
          </Card>
        ))}
      </div>
      {allDone && !susDone[block] ? (
        <Card className="mt-4 gap-3 py-4">
          <CardHeader className="px-4">
            <CardTitle className="text-base" role="heading" aria-level={2}>
              Questionnaire about the tool you just used
            </CardTitle>
            <CardDescription>1 = strongly disagree, 5 = strongly agree.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 px-4">
            {SUS_ITEMS.map((q, i) => (
              <fieldset
                key={i}
                className="flex flex-col gap-2 border-b pb-3 last:border-0 sm:flex-row sm:items-center sm:justify-between"
              >
                <legend className="float-left text-sm sm:max-w-[60%]">
                  {i + 1}. {q}
                </legend>
                <div className="flex gap-1">
                  {[1, 2, 3, 4, 5].map((v) => (
                    <label
                      key={v}
                      className="flex size-9 cursor-pointer items-center justify-center rounded-md border text-sm has-[:checked]:border-primary has-[:checked]:bg-primary has-[:checked]:text-primary-foreground has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50"
                    >
                      <input
                        type="radio"
                        className="sr-only"
                        name={`sus${i}`}
                        aria-label={`${v}`}
                        checked={sus[i] === v}
                        onChange={() => setSus(sus.map((x, j) => (j === i ? v : x)))}
                      />
                      {v}
                    </label>
                  ))}
                </div>
              </fieldset>
            ))}
            <Button
              disabled={sus.some((x) => x === 0)}
              onClick={async () => {
                await send({
                  type: "sus",
                  participant,
                  condition: current.condition,
                  answers: sus,
                });
                setSusDone({ ...susDone, [block]: true });
                setSus(Array(10).fill(0));
                setBlock(block + 1);
                setDone({});
              }}
            >
              Submit questionnaire and continue
            </Button>
          </CardContent>
        </Card>
      ) : null}
    </>
  );
}
