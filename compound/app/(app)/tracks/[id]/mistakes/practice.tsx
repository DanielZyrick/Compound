import { CodeBlock } from "@/components/code-block";
import { RichText } from "@/components/rich-text";
import { isCorrectChoice } from "@/lib/lessons/choices";
import { answerLanguage, fileMarker } from "@/lib/lessons/code-editing";
import { formatShortDate } from "@/lib/dates/calendar";
import { MAX_PRACTICE_PER_MISTAKE } from "@/lib/mistakes/practice";
import type { PracticeRow, StagedMistake } from "@/lib/mistakes/queries";
import { sqlSetupFrom } from "@/lib/runner/run";
import { MultipleChoiceExercise, OpenExercise } from "../../exercises";
import { PracticeButton } from "./practice-button";

/**
 * A mistake's practice exercises and check-backs (oldest first), then what
 * its stage allows: another practice exercise, or the check-back a week after
 * a fix. Uses the lesson's exercise components; anything that could give the
 * answer away is only sent once it's answered.
 */
export function Practice({
  mistake,
  practice,
  currentYear,
}: {
  mistake: StagedMistake;
  practice: PracticeRow[];
  currentYear: string;
}) {
  const { stage, checks } = mistake;
  const target = { lessonId: mistake.lessonId, exerciseIndex: mistake.exerciseIndex };
  // Practice exercises are numbered; check-backs are named as such.
  let number = 0;
  const labelOf = (row: PracticeRow) =>
    (checks.has(row.id) ? "Check-back" : `Practice ${++number}`) + (row.source === "demo" ? " · example" : "");
  const labels = practice.map(labelOf);

  return (
    <div className="flex flex-col gap-3">
      {practice.map((row, i) => (
        <PracticeExercise key={row.id} row={row} label={labels[i]} />
      ))}
      {stage.kind === "review" && stage.afterCheck && (
        <p className="text-sm text-muted-foreground">Not quite on the check-back, so it&apos;s back for review.</p>
      )}
      {stage.kind === "review" && stage.practice === "ready" && (
        <PracticeButton {...target} label={practice.length > 0 ? "Practice again" : "Practice this"} />
      )}
      {stage.kind === "review" && stage.practice === "used_up" && (
        <p className="text-sm text-muted-foreground">
          You&apos;ve had {MAX_PRACTICE_PER_MISTAKE} practice exercises for this one. Going over the lesson again may
          help more now.
        </p>
      )}
      {stage.kind === "check_due" && (
        <div className="flex flex-col gap-2 rounded-xl border border-primary/30 bg-primary/5 p-3">
          <p className="text-sm">
            <span className="font-medium">You fixed this on {formatShortDate(stage.fixedOn, currentYear)}. Still got it?</span>{" "}
            One fresh question on the same idea: get it right and it&apos;s learned for good.
          </p>
          <PracticeButton {...target} label="Try it again" />
        </div>
      )}
      {stage.kind === "learned" && (
        <p className="text-sm text-success">Right on the check-back: learned for good.</p>
      )}
    </div>
  );
}

function PracticeExercise({ row, label }: { row: PracticeRow; label: string }) {
  const { exercise } = row;
  const target = { practiceId: row.id };
  const code = exercise.code && <CodeBlock block={{ ...exercise.code, output: null, result: null }} />;

  if (exercise.type === "multiple_choice") {
    const chosen = Number(row.answer);
    const isCorrect = row.answered && isCorrectChoice(exercise.choices, chosen, exercise.answerIndex);
    return (
      <MultipleChoiceExercise
        target={target}
        label={label}
        question={exercise.question}
        code={code}
        choices={exercise.choices}
        result={
          row.answered
            ? { chosen, correctIndex: isCorrect ? chosen : exercise.answerIndex, isCorrect, explanation: exercise.explanation }
            : null
        }
      />
    );
  }

  const language = answerLanguage(exercise.sampleAnswer);
  return (
    <OpenExercise
      target={target}
      label={label}
      question={exercise.question}
      code={code}
      hint={exercise.hint}
      answerLanguage={language}
      fileMarker={fileMarker(exercise.sampleAnswer)}
      attempts={
        row.answered && row.answer !== null
          ? [
              {
                answer: row.answer,
                answerCode: language && (
                  <CodeBlock block={{ language, filename: null, code: row.answer, output: null, result: null }} />
                ),
                isCorrect: row.isCorrect,
                feedback: row.feedback && <RichText text={row.feedback} />,
                betterVersion: row.betterVersion && row.isCorrect !== null && <RichText text={row.betterVersion} />,
              },
            ]
          : []
      }
      remaining={row.answered ? 0 : 1}
      sampleAnswer={row.answered ? <RichText text={exercise.sampleAnswer} /> : null}
      usedUpText={null}
      runSetup={sqlSetupFrom(exercise.code)}
    />
  );
}
