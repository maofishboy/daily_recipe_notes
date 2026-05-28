"use client";

import { useState } from "react";
import {
  INGREDIENT_UNIT_OPTIONS,
  type IngredientRow,
  type StepRow
} from "@/app/recipes/recipe-form-data";

const DEFAULT_VISIBLE_ROWS = 1;

function createBlankIngredientRow(index: number): IngredientRow {
  return {
    key: `ingredient-extra-${index}`,
    name: "",
    quantity: "",
    unit: ""
  };
}

function createBlankStepRow(index: number): StepRow {
  return {
    key: `step-extra-${index}`,
    description: "",
    note: "",
    timerMinutes: ""
  };
}

function hasExistingIngredientData(row: IngredientRow) {
  return Boolean(row.name || row.quantity || row.unit);
}

function hasExistingStepData(row: StepRow) {
  return Boolean(row.description || row.note || row.timerMinutes);
}

function getVisibleRows<T>(rows: T[], expanded: boolean) {
  return expanded ? rows : rows.slice(0, DEFAULT_VISIBLE_ROWS);
}

export function RecipeIngredientsSection({
  rows,
  noteValue
}: {
  rows: IngredientRow[];
  noteValue: string;
}) {
  const [ingredientRows, setIngredientRows] = useState(rows);
  const [expanded, setExpanded] = useState(rows.some(hasExistingIngredientData) || rows.length <= DEFAULT_VISIBLE_ROWS);
  const hiddenCount = Math.max(ingredientRows.length - DEFAULT_VISIBLE_ROWS, 0);
  const visibleRows = getVisibleRows(ingredientRows, expanded);
  const shouldScroll = expanded && ingredientRows.length > 6;

  return (
    <section className="section-card">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="eyebrow">Ingredients</p>
          <h2 className="mt-2 text-2xl font-semibold">食材</h2>
        </div>
        <p className="text-sm text-[var(--muted)]">先填最重要的食材，需要時再新增更多列。</p>
      </div>

      <div className={`mt-5 space-y-3 ${shouldScroll ? "max-h-[28rem] overflow-y-auto pr-1" : ""}`}>
        {visibleRows.map((ingredient, index) => (
          <div key={ingredient.key} className="grid gap-3 md:grid-cols-[1.2fr_0.5fr_0.72fr_auto]">
            <label>
              <span className="field-label md:hidden">食材名稱</span>
              <input
                name="ingredientName"
                defaultValue={ingredient.name}
                placeholder={`食材 ${index + 1}`}
                className="form-control"
              />
            </label>
            <label>
              <span className="field-label md:hidden">數量</span>
              <input
                name="ingredientQuantity"
                defaultValue={ingredient.quantity}
                placeholder="數量"
                className="form-control"
              />
            </label>
            <label>
              <span className="field-label md:hidden">單位</span>
              <select name="ingredientUnit" defaultValue={ingredient.unit} className="form-control">
                <option value="">選擇單位</option>
                {INGREDIENT_UNIT_OPTIONS.map((unit) => (
                  <option key={unit} value={unit}>
                    {unit}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={() => {
                setIngredientRows((previous) => {
                  if (previous.length <= 1) {
                    return previous;
                  }

                  const nextRows = previous.filter((_, rowIndex) => rowIndex !== index);

                  if (nextRows.length <= DEFAULT_VISIBLE_ROWS) {
                    setExpanded(false);
                  }

                  return nextRows;
                });
              }}
              className="btn-secondary"
            >
              移除
            </button>
          </div>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => {
            setIngredientRows((previous) => [...previous, createBlankIngredientRow(previous.length)]);
            setExpanded(true);
          }}
          className="btn-secondary"
        >
          新增食材
        </button>

        {hiddenCount > 0 ? (
          <button
            type="button"
            onClick={() => setExpanded((previous) => !previous)}
            className="text-sm font-semibold text-[var(--accent)]"
          >
            {expanded ? "收合食材" : `顯示另外 ${hiddenCount} 項`}
          </button>
        ) : null}
      </div>

      <label className="mt-5 block">
        <span className="field-label">備註</span>
        <textarea
          name="note"
          rows={4}
          defaultValue={noteValue}
          placeholder="例如：替代食材、醃料比例、下次想調整的地方"
          className="form-control"
        />
      </label>
    </section>
  );
}

export function RecipeStepsSection({ rows }: { rows: StepRow[] }) {
  const [stepRows, setStepRows] = useState(rows);
  const [expanded, setExpanded] = useState(rows.some(hasExistingStepData) || rows.length <= DEFAULT_VISIBLE_ROWS);
  const hiddenCount = Math.max(stepRows.length - DEFAULT_VISIBLE_ROWS, 0);
  const visibleRows = getVisibleRows(stepRows, expanded);
  const shouldScroll = expanded && stepRows.length > 6;

  return (
    <section className="section-card">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="eyebrow">Steps</p>
          <h2 className="mt-2 text-2xl font-semibold">步驟</h2>
        </div>
        <p className="text-sm text-[var(--muted)]">每一步用一句清楚指令，Cooking Mode 會逐步顯示。</p>
      </div>

      <div className={`mt-5 space-y-3 ${shouldScroll ? "max-h-[30rem] overflow-y-auto pr-1" : ""}`}>
        {visibleRows.map((step, index) => (
          <div key={step.key} className="grid gap-3 md:grid-cols-[1.35fr_0.55fr_0.9fr_auto]">
            <label>
              <span className="field-label md:hidden">步驟內容</span>
              <input
                name="stepDescription"
                defaultValue={step.description}
                placeholder={`步驟 ${index + 1}`}
                className="form-control"
              />
            </label>
            <label>
              <span className="field-label md:hidden">計時</span>
              <input
                name="stepTimerMinutes"
                type="number"
                min={0}
                max={1440}
                defaultValue={step.timerMinutes}
                placeholder="分鐘"
                className="form-control"
              />
            </label>
            <label>
              <span className="field-label md:hidden">備註</span>
              <input name="stepNote" defaultValue={step.note} placeholder="備註" className="form-control" />
            </label>
            <button
              type="button"
              onClick={() => {
                setStepRows((previous) => {
                  if (previous.length <= 1) {
                    return previous;
                  }

                  const nextRows = previous.filter((_, rowIndex) => rowIndex !== index);

                  if (nextRows.length <= DEFAULT_VISIBLE_ROWS) {
                    setExpanded(false);
                  }

                  return nextRows;
                });
              }}
              className="btn-secondary"
            >
              移除
            </button>
          </div>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => {
            setStepRows((previous) => [...previous, createBlankStepRow(previous.length)]);
            setExpanded(true);
          }}
          className="btn-secondary"
        >
          新增步驟
        </button>

        {hiddenCount > 0 ? (
          <button
            type="button"
            onClick={() => setExpanded((previous) => !previous)}
            className="text-sm font-semibold text-[var(--accent)]"
          >
            {expanded ? "收合步驟" : `顯示另外 ${hiddenCount} 步`}
          </button>
        ) : null}
      </div>

      <p className="mt-4 text-sm leading-7 text-[var(--muted)]">
        計時欄可填 0 或留空。填入分鐘後，Cooking Mode 會在該步驟提供計時器。
      </p>
    </section>
  );
}
