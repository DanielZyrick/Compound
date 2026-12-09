"use client";

import { useState, useTransition } from "react";
import { Check, X } from "lucide-react";
import { CodeInput } from "@/components/code-input";
import { InlineText } from "@/components/inline-text";
import { noteFor, RunButton, RunOutput, useRunner } from "@/components/run-code";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { plainText } from "@/lib/lessons/rich-text";
import { runnerFor } from "@/lib/runner/run";
import { cn } from "@/lib/utils";
import { answerMultipleChoice, submitOpenAnswer } from "./[id]/day/[n]/actions";
import { answerPracticeChoice, submitPracticeAnswer } from "./[id]/mistakes/actions";

// Exercises in a lesson, and practice exercises for mistakes: the same
// components, sending the answer to the right action (see ExerciseTarget).
// The exercise props only ever contain what the learner may see: answers,
// explanations and sample answers arrive from the server after an attempt.
// Text may hold `inline code`, shown by <InlineText>. Anything that can hold a
// whole code block (the question's code, feedback, sample answers) arrives as
// a node the server has already rendered and coloured.

/** Where an answer goes: an exercise in a lesson, or a practice exercise. */
export type ExerciseTarget = { lessonId: string; index: number } | { practiceId: string };

const targetKey = (target: ExerciseTarget) =>
  "practiceId" in target ? `practice-${target.practiceId}` : `exercise-${target.index}`;

export type MultipleChoiceProps = {
  target: ExerciseTarget;
  /** The card's small heading, e.g. "Exercise 1". */
  label: string;
  question: string;
  /** The code the question is about, already rendered. */
  code?: React.ReactNode;
  choices: string[];
  result: { chosen: number; correctIndex: number; isCorrect: boolean; explanation: string } | null;
};

export function MultipleChoiceExercise({ target, label, question, code, choices, result }: MultipleChoiceProps) {
  const [selected, setSelected] = useState<number | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [pending, startTransition] = useTransition();
  const name = targetKey(target);

  function check() {
    if (selected === null) return setErrors(["Choose an answer first."]);
    setErrors([]);
    startTransition(async () => {
      const response =
        "practiceId" in target
          ? await answerPracticeChoice({ practiceId: target.practiceId, choiceIndex: selected })
          : await answerMultipleChoice({ lessonId: target.lessonId, exerciseIndex: target.index, choiceIndex: selected });
      setErrors(response.errors);
    });
  }

  return (
    <ExerciseCard label={label} question={question} code={code}>
      <fieldset disabled={result !== null || pending} className="flex flex-col gap-2">
        <legend className="sr-only">{plainText(question)}</legend>
        {choices.map((choice, i) => {
          const isChosen = result ? result.chosen === i : selected === i;
          const isAnswer = result?.correctIndex === i;
          return (
            <label
              key={i}
              className={cn(
                "flex cursor-pointer items-center gap-3 rounded-xl border p-3 text-sm transition-colors has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
                !result && "hover:bg-muted",
                !result && isChosen && "border-primary bg-primary/5",
                result && isAnswer && "border-success bg-success/10",
                result && isChosen && !isAnswer && "border-destructive bg-destructive/5",
                result && "cursor-default",
              )}
            >
              {/*
                The native radio stays for keyboards and screen readers, but the
                circle on screen is drawn from React's state, so what you see is
                always what "Check answer" sends. onClick as well as onChange: a
                click on a circle the browser already filled (say, while the page
                was loading) fires no change event, but must still select it.
              */}
              <input
                type="radio"
                name={name}
                checked={isChosen}
                onChange={() => setSelected(i)}
                onClick={() => setSelected(i)}
                className="sr-only"
              />
              <span
                aria-hidden
                className={cn(
                  "grid size-5 shrink-0 place-items-center rounded-full border-2 transition-colors",
                  isChosen ? "border-primary" : "border-muted-foreground/40",
                  result && isAnswer && "border-success",
                  result && isChosen && !isAnswer && "border-destructive",
                )}
              >
                {isChosen && (
                  <span
                    className={cn(
                      "size-2.5 rounded-full",
                      result ? (isAnswer ? "bg-success" : "bg-destructive") : "bg-primary",
                    )}
                  />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <InlineText text={choice} />
              </span>
              {result && isAnswer && <Check className="size-4 text-success" aria-label="Correct answer" />}
              {result && isChosen && !isAnswer && <X className="size-4 text-destructive" aria-label="Your answer" />}
            </label>
          );
        })}
      </fieldset>

      {result ? (
        <ResultNote correct={result.isCorrect}>
          <p className="whitespace-pre-line">
            <InlineText text={result.explanation} />
          </p>
        </ResultNote>
      ) : (
        <Button onClick={check} disabled={pending} variant="outline" className="mt-3 self-start">
          {pending ? "Checking…" : "Check answer"}
        </Button>
      )}
      <Errors errors={errors} />
    </ExerciseCard>
  );
}

export type OpenAttempt = {
  answer: string;
  /** A code answer as a coloured block, rendered on the server; null for prose. */
  answerCode?: React.ReactNode;
  isCorrect: boolean | null; // null: not graded (demo mode)
  /** Rendered on the server; null when there's none to show. */
  feedback: React.ReactNode;
  betterVersion: React.ReactNode;
};

export type OpenProps = {
  target: ExerciseTarget;
  /** The card's small heading, e.g. "Exercise 3". */
  label: string;
  question: string;
  /** The code the question is about, already rendered. */
  code?: React.ReactNode;
  hint: string | null;
  /** Set when the answer is code: it is typed in a code box, in this language. */
  answerLanguage?: string | null;
  /** An older lesson whose sample is several files: how to name a file in the one box (fileMarker). */
  fileMarker?: string | null;
  attempts: OpenAttempt[];
  remaining: number;
  /** Revealed by the server after the first attempt, already rendered. */
  sampleAnswer: React.ReactNode;
  /** Shown when no tries are left; null shows nothing. */
  usedUpText?: string | null;
  /** SQL tasks: the tables from the question's code, run before the answer (sqlSetupFrom). */
  runSetup?: string | null;
};

export function OpenExercise({
  target,
  label,
  question,
  code,
  hint,
  answerLanguage = null,
  fileMarker = null,
  attempts,
  remaining,
  sampleAnswer,
  usedUpText = "You've used all reviews for this exercise.",
  runSetup = null,
}: OpenProps) {
  const [answer, setAnswer] = useState(attempts.at(-1)?.answer ?? "");
  const [errors, setErrors] = useState<string[]>([]);
  const [pending, startTransition] = useTransition();
  const id = `answer-${targetKey(target)}`;
  // A code answer can be run here first, to see what it gives (lib/runner/run.ts). SQL needs its tables.
  const found = runnerFor(answerLanguage);
  const runner = found === "sql" && !runSetup ? null : found;
  const running = useRunner(runner ?? "javascript");

  function submit() {
    setErrors([]);
    startTransition(async () => {
      const response =
        "practiceId" in target
          ? await submitPracticeAnswer({ practiceId: target.practiceId, answer })
          : await submitOpenAnswer({ lessonId: target.lessonId, exerciseIndex: target.index, answer });
      setErrors(response.errors);
    });
  }

  return (
    <ExerciseCard label={label} question={question} code={code}>
      {hint && (
        <p className="-mt-1 mb-3 text-sm text-muted-foreground">
          Hint: <InlineText text={hint} />
        </p>
      )}

      {attempts.map((attempt, i) => (
        <div key={i} className="mb-3 rounded-xl border bg-muted/40 p-3 text-sm">
          <p className="text-xs font-medium text-muted-foreground">Your answer {attempts.length > 1 ? i + 1 : ""}</p>
          {attempt.answerCode ? (
            <div className="mt-2">{attempt.answerCode}</div>
          ) : (
            <p className="mt-1 whitespace-pre-line">{attempt.answer}</p>
          )}
          {attempt.feedback && (
            <ResultNote correct={attempt.isCorrect}>
              {attempt.feedback}
              {attempt.betterVersion && (
                <div className="mt-3">
                  <p className="mb-1 font-medium">A stronger version:</p>
                  {attempt.betterVersion}
                </div>
              )}
            </ResultNote>
          )}
        </div>
      ))}

      {sampleAnswer && (
        <details className="mb-3 text-sm">
          <summary className="cursor-pointer font-medium">Show an example answer</summary>
          <div className="mt-2 text-muted-foreground">{sampleAnswer}</div>
        </details>
      )}

      {remaining > 0 ? (
        <div className="flex flex-col gap-2">
          <Label htmlFor={id} className="sr-only">
            Your answer
          </Label>
          {answerLanguage ? (
            <CodeInput id={id} value={answer} onChange={setAnswer} language={answerLanguage} fileMarker={fileMarker} maxLength={2000} disabled={pending} />
          ) : (
            <Textarea
              id={id}
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              placeholder="Write your answer…"
              maxLength={2000}
              disabled={pending}
              className="min-h-24"
            />
          )}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-muted-foreground">
              {remaining} {remaining === 1 ? "review" : "reviews"} left
            </span>
            <div className="flex gap-2">
              {runner && (
                <RunButton
                  onClick={() => running.run(answer, runSetup)}
                  pending={running.pending}
                  loading={running.loading}
                  label="Run your code"
                />
              )}
              <Button onClick={submit} disabled={pending || answer.trim().length === 0} variant="outline">
                {pending ? "Reviewing…" : attempts.length > 0 ? "Try again" : "Get feedback"}
              </Button>
            </div>
          </div>
          {runner && noteFor(runner) && <p className="text-xs text-muted-foreground">{noteFor(runner)}</p>}
          {runner && running.result && <RunOutput result={running.result} className="rounded-xl border bg-muted/40 p-3" />}
        </div>
      ) : (
        usedUpText && <p className="text-xs text-muted-foreground">{usedUpText}</p>
      )}
      <Errors errors={errors} />
    </ExerciseCard>
  );
}

function ExerciseCard({
  label,
  question,
  code,
  children,
}: {
  label: string;
  question: string;
  code?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="flex min-w-0 flex-col rounded-2xl border p-5">
      <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{label}</p>
      <h3 className="mt-1 mb-4 font-medium whitespace-pre-line">
        <InlineText text={question} />
      </h3>
      {code && <div className="-mt-1 mb-4">{code}</div>}
      {children}
    </section>
  );
}

function ResultNote({ correct, children }: { correct: boolean | null; children: React.ReactNode }) {
  const label = correct === null ? "Not graded" : correct ? "Correct" : "Not quite";
  return (
    <div
      className={cn(
        "mt-3 rounded-lg p-3 text-sm",
        correct === null && "bg-muted",
        correct === true && "bg-success/10",
        correct === false && "bg-destructive/5",
      )}
    >
      <p
        className={cn(
          "font-medium",
          correct === true && "text-success",
          correct === false && "text-destructive",
        )}
      >
        {label}
      </p>
      <div className="mt-1">{children}</div>
    </div>
  );
}

function Errors({ errors }: { errors: string[] }) {
  if (errors.length === 0) return null;
  return (
    <p role="alert" className="mt-2 text-sm text-destructive">
      {errors.join(" ")}
    </p>
  );
}
