export const INGREDIENT_UNIT_OPTIONS = [
  "g",
  "ml",
  "克",
  "毫升",
  "大匙",
  "小匙",
  "杯",
  "顆",
  "片",
  "瓣",
  "把",
  "份",
  "適量"
] as const;

export const DEFAULT_RECIPE_IMAGE_URL = "/logo.png";

export type IngredientRow = {
  key: string;
  name: string;
  quantity: string;
  unit: string;
};

export type StepRow = {
  key: string;
  description: string;
  note: string;
  timerMinutes: string;
};

export function buildIngredientRows(
  ingredients: Array<{
    id?: string;
    name: string;
    quantity: { toString(): string } | string | null;
    unit: string | null;
  }>,
  minimum = 1
) {
  const rows: IngredientRow[] = ingredients.map((ingredient, index) => ({
    key: ingredient.id ?? `ingredient-${index}`,
    name: ingredient.name,
    quantity:
      typeof ingredient.quantity === "string"
        ? ingredient.quantity
        : ingredient.quantity?.toString() ?? "",
    unit: ingredient.unit ?? ""
  }));

  while (rows.length < minimum) {
    rows.push({
      key: `blank-ingredient-${rows.length}`,
      name: "",
      quantity: "",
      unit: ""
    });
  }

  return rows;
}

export function buildStepRows(
  steps: Array<{
    id?: string;
    description: string;
    note: string | null;
    timerMinutes: number | string | null;
  }>,
  minimum = 1
) {
  const rows: StepRow[] = steps.map((step, index) => ({
    key: step.id ?? `step-${index}`,
    description: step.description,
    note: step.note ?? "",
    timerMinutes:
      typeof step.timerMinutes === "string"
        ? step.timerMinutes
        : step.timerMinutes?.toString() ?? ""
  }));

  while (rows.length < minimum) {
    rows.push({
      key: `blank-step-${rows.length}`,
      description: "",
      note: "",
      timerMinutes: ""
    });
  }

  return rows;
}
