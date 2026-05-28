"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

type CookingIngredient = {
  id: string;
  name: string;
  amount: string;
  note: string | null;
};

type CookingStep = {
  id: string;
  description: string;
  note: string | null;
  timerMinutes: number | null;
};

type CookingModeClientProps = {
  recipeId: string;
  recipeTitle: string;
  targetServings: number;
  baseServings: number;
  ingredients: CookingIngredient[];
  steps: CookingStep[];
};

function formatRemainingTime(totalSeconds: number) {
  const safeSeconds = Math.max(totalSeconds, 0);
  const minutes = Math.floor(safeSeconds / 60);
  const seconds = safeSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

export default function CookingModeClient({
  recipeId,
  recipeTitle,
  targetServings,
  baseServings,
  ingredients,
  steps
}: CookingModeClientProps) {
  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const [timerSeconds, setTimerSeconds] = useState(0);
  const [isTimerRunning, setIsTimerRunning] = useState(false);

  const currentStep = steps[currentStepIndex] ?? null;

  useEffect(() => {
    if (!isTimerRunning || timerSeconds <= 0) {
      if (timerSeconds <= 0) {
        setIsTimerRunning(false);
      }
      return;
    }

    const timeoutId = window.setTimeout(() => {
      setTimerSeconds((previous) => previous - 1);
    }, 1000);

    return () => window.clearTimeout(timeoutId);
  }, [isTimerRunning, timerSeconds]);

  useEffect(() => {
    if (!currentStep?.timerMinutes) {
      setTimerSeconds(0);
      setIsTimerRunning(false);
      return;
    }

    setTimerSeconds(currentStep.timerMinutes * 60);
    setIsTimerRunning(false);
  }, [currentStep?.id, currentStep?.timerMinutes]);

  const progressLabel = useMemo(() => {
    if (steps.length === 0) {
      return "這道食譜尚未新增步驟";
    }

    return `步驟 ${currentStepIndex + 1} / ${steps.length}`;
  }, [currentStepIndex, steps.length]);

  return (
    <main className="page-shell">
      <div className="grid gap-5 lg:grid-cols-[0.72fr_1.28fr]">
        <aside className="soft-panel rounded-panel p-5 lg:sticky lg:top-32 lg:self-start">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="eyebrow">Cooking Mode</p>
              <h1 className="mt-2 text-2xl font-semibold leading-tight">{recipeTitle}</h1>
              <p className="mt-3 text-sm leading-7 text-[var(--muted)]">
                基準 {baseServings} 份，目前以 {targetServings} 份閱讀。做菜時優先看目前步驟，食材清單可隨時展開確認。
              </p>
            </div>

            <Link href={`/recipes/${recipeId}?servings=${targetServings}`} className="btn-secondary shrink-0">
              返回
            </Link>
          </div>

          <details className="mt-5 rounded-panel border border-[var(--line)] bg-[var(--surface)] p-4" open>
            <summary className="cursor-pointer list-none">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="eyebrow">Ingredients</p>
                  <h2 className="mt-2 text-xl font-semibold">食材清單</h2>
                </div>
                <span className="text-sm text-[var(--muted)]">{ingredients.length} 項</span>
              </div>
            </summary>

            {ingredients.length === 0 ? (
              <p className="mt-4 text-sm text-[var(--muted)]">這道食譜尚未新增食材。</p>
            ) : (
              <ul className="mt-4 max-h-[28rem] space-y-3 overflow-y-auto pr-1">
                {ingredients.map((ingredient) => (
                  <li key={ingredient.id} className="rounded-panel border border-[var(--line)] px-4 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold">{ingredient.name}</span>
                      <span className="text-sm text-[var(--muted)]">{ingredient.amount}</span>
                    </div>
                    {ingredient.note ? (
                      <p className="mt-2 text-sm text-[var(--muted)]">{ingredient.note}</p>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </details>
        </aside>

        <section className="soft-panel rounded-panel p-5">
          {currentStep ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="eyebrow">{progressLabel}</p>
                  <h2 className="mt-2 text-2xl font-semibold md:text-3xl">目前步驟</h2>
                </div>

                <div className="rounded-panel border border-[var(--line)] bg-[var(--surface)] px-5 py-4 text-right">
                  <p className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--muted)]">Timer</p>
                  <p className="mt-1 text-3xl font-semibold md:text-4xl">{formatRemainingTime(timerSeconds)}</p>
                </div>
              </div>

              <article className="mt-6 min-h-[240px] rounded-panel border border-[var(--line)] bg-[var(--surface)] p-5 md:p-6">
                <p className="text-sm font-semibold text-[var(--accent)]">步驟 {currentStepIndex + 1}</p>
                <p className="mt-4 whitespace-pre-wrap text-2xl leading-10 text-[var(--text)] md:text-[1.85rem] md:leading-[2.7rem]">
                  {currentStep.description}
                </p>
                {currentStep.note ? (
                  <p className="mt-5 whitespace-pre-wrap rounded-panel bg-[var(--surface-warm)] p-4 text-sm leading-7 text-[var(--muted)]">
                    {currentStep.note}
                  </p>
                ) : null}
              </article>

              <div className="sticky-action-bar mt-6">
                <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => setCurrentStepIndex((previous) => Math.max(previous - 1, 0))}
                    disabled={currentStepIndex === 0}
                    className="btn-secondary disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    上一步
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setCurrentStepIndex((previous) => Math.min(previous + 1, steps.length - 1))
                    }
                    disabled={currentStepIndex >= steps.length - 1}
                    className="btn-cook disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    下一步
                  </button>

                  {currentStep.timerMinutes ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setIsTimerRunning((previous) => !previous)}
                        className="btn-secondary"
                      >
                        {isTimerRunning ? "暫停計時" : "開始計時"}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setTimerSeconds(currentStep.timerMinutes! * 60);
                          setIsTimerRunning(false);
                        }}
                        className="btn-secondary"
                      >
                        重設
                      </button>
                    </>
                  ) : null}
                </div>
              </div>

              <div className="mt-6 grid gap-3 md:grid-cols-3">
                {steps.map((step, index) => (
                  <button
                    key={step.id}
                    type="button"
                    onClick={() => setCurrentStepIndex(index)}
                    className={`rounded-panel border px-4 py-4 text-left ${
                      index === currentStepIndex
                        ? "border-[var(--cook)] bg-[var(--cook-soft)]"
                        : "border-[var(--line)] bg-[var(--surface)]"
                    }`}
                  >
                    <p className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--muted)]">
                      步驟 {index + 1}
                    </p>
                    <p className="mt-2 line-clamp-3 text-sm leading-6 text-[var(--text)]">
                      {step.description}
                    </p>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <div className="rounded-panel border border-dashed border-[var(--line)] p-8 text-sm leading-7 text-[var(--muted)]">
              這道食譜還沒有步驟。請回到編輯頁新增步驟後再使用 Cooking Mode。
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
