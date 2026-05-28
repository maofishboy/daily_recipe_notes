import { notFound } from "next/navigation";
import CookingModeClient from "@/app/recipes/[id]/cook/cooking-mode-client";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

function readParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function normalizeServings(value: string | undefined, fallback: number) {
  if (!value) {
    return fallback;
  }

  const parsed = Number(value);

  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 20) {
    return fallback;
  }

  return parsed;
}

function formatScaledQuantity(value: number) {
  const rounded = Math.round(value * 100) / 100;

  if (Number.isInteger(rounded)) {
    return String(rounded);
  }

  return rounded.toFixed(2).replace(/\.?0+$/, "");
}

function getIngredientAmount(
  quantity: { toString(): string } | null,
  unit: string | null,
  scalable: boolean,
  targetServings: number,
  baseServings: number
) {
  if (!quantity) {
    return unit || "依需求";
  }

  const numericValue = Number(quantity.toString());

  if (!Number.isFinite(numericValue)) {
    return [quantity.toString(), unit].filter(Boolean).join(" ");
  }

  const scaledValue = scalable ? (numericValue * targetServings) / baseServings : numericValue;
  return [formatScaledQuantity(scaledValue), unit].filter(Boolean).join(" ");
}

export default async function CookingModePage({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const { id } = await params;
  const query = await searchParams;

  const recipe = await prisma.recipe.findFirst({
    where: {
      id,
      userId: user.id
    },
    include: {
      ingredients: {
        orderBy: {
          sortOrder: "asc"
        }
      },
      steps: {
        orderBy: {
          sortOrder: "asc"
        }
      }
    }
  });

  if (!recipe) {
    notFound();
  }

  const targetServings = normalizeServings(readParam(query.servings), recipe.servingsBase);

  return (
    <CookingModeClient
      recipeId={recipe.id}
      recipeTitle={recipe.title}
      targetServings={targetServings}
      baseServings={recipe.servingsBase}
      ingredients={recipe.ingredients.map((ingredient) => ({
        id: ingredient.id,
        name: ingredient.name,
        amount: getIngredientAmount(
          ingredient.quantity,
          ingredient.unit,
          ingredient.scalable,
          targetServings,
          recipe.servingsBase
        ),
        note: ingredient.note
      }))}
      steps={recipe.steps.map((step) => ({
        id: step.id,
        description: step.description,
        note: step.note,
        timerMinutes: step.timerMinutes
      }))}
    />
  );
}
