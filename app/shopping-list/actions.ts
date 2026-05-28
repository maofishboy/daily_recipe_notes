"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ensureShoppingList, requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

function normalizeText(value: FormDataEntryValue | null) {
  return String(value ?? "").trim();
}

function normalizePositiveInt(value: FormDataEntryValue | null, fallback: number) {
  const raw = normalizeText(value);

  if (!raw) {
    return fallback;
  }

  const parsed = Number(raw);

  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 20) {
    return fallback;
  }

  return parsed;
}

function formatQuantity(value: number) {
  const rounded = Math.round(value * 100) / 100;

  if (Number.isInteger(rounded)) {
    return String(rounded);
  }

  return rounded.toFixed(2).replace(/\.?0+$/, "");
}

function normalizeOptionalText(value: string | null | undefined) {
  const normalized = value?.trim();
  return normalized ? normalized : null;
}

function buildIngredientKey(name: string, unit: string | null) {
  return `${name.trim().toLocaleLowerCase("zh-TW")}::${(unit ?? "").trim().toLocaleLowerCase("zh-TW")}`;
}

function mergeNotes(current: string | null, incoming: string | null) {
  const notes = Array.from(
    new Set([normalizeOptionalText(current), normalizeOptionalText(incoming)].filter(Boolean))
  );

  return notes.length > 0 ? notes.join(" / ") : null;
}

function getScaledQuantity(
  quantity: { toString(): string } | null,
  scalable: boolean,
  targetServings: number,
  baseServings: number
) {
  if (!quantity) {
    return null;
  }

  const numericValue = Number(quantity.toString());

  if (!Number.isFinite(numericValue)) {
    return null;
  }

  const scaledValue = scalable ? (numericValue * targetServings) / baseServings : numericValue;
  return Math.round(scaledValue * 100) / 100;
}

async function rebuildShoppingListFromRecipes(
  userId: string,
  selections: Array<{ recipeId: string; servings: number }>
) {
  await ensureShoppingList(userId);

  await prisma.$transaction(async (tx) => {
    const shoppingList = await tx.shoppingList.findUniqueOrThrow({
      where: {
        userId
      }
    });

    await tx.shoppingListItem.deleteMany({
      where: {
        shoppingListId: shoppingList.id
      }
    });

    await tx.shoppingListRecipe.deleteMany({
      where: {
        shoppingListId: shoppingList.id
      }
    });

    if (selections.length === 0) {
      return;
    }

    const recipes = await tx.recipe.findMany({
      where: {
        userId,
        id: {
          in: selections.map((selection) => selection.recipeId)
        }
      },
      include: {
        ingredients: {
          orderBy: {
            sortOrder: "asc"
          }
        }
      }
    });

    const recipeMap = new Map(recipes.map((recipe) => [recipe.id, recipe]));

    const aggregatedItems = new Map<
      string,
      {
        name: string;
        quantity: number | null;
        unit: string | null;
        note: string | null;
        scalable: boolean;
      }
    >();

    for (const selection of selections) {
      const recipe = recipeMap.get(selection.recipeId);

      if (!recipe) {
        continue;
      }

      await tx.shoppingListRecipe.create({
        data: {
          shoppingListId: shoppingList.id,
          recipeId: recipe.id,
          servings: selection.servings
        }
      });

      if (recipe.ingredients.length > 0) {
        recipe.ingredients.forEach((ingredient) => {
          const normalizedName = ingredient.name.trim();
          const normalizedUnit = normalizeOptionalText(ingredient.unit);
          const key = buildIngredientKey(normalizedName, normalizedUnit);
          const scaledQuantity = getScaledQuantity(
            ingredient.quantity,
            ingredient.scalable,
            selection.servings,
            recipe.servingsBase
          );
          const existingItem = aggregatedItems.get(key);

          if (!existingItem) {
            aggregatedItems.set(key, {
              name: normalizedName,
              quantity: scaledQuantity,
              unit: normalizedUnit,
              note: normalizeOptionalText(ingredient.note),
              scalable: ingredient.scalable
            });
            return;
          }

          aggregatedItems.set(key, {
            ...existingItem,
            quantity:
              existingItem.quantity !== null && scaledQuantity !== null
                ? Math.round((existingItem.quantity + scaledQuantity) * 100) / 100
                : existingItem.quantity ?? scaledQuantity,
            note: mergeNotes(existingItem.note, ingredient.note)
          });
        });
      }
    }

    if (aggregatedItems.size > 0) {
      await tx.shoppingListItem.createMany({
        data: Array.from(aggregatedItems.values()).map((item) => ({
          shoppingListId: shoppingList.id,
          shoppingListRecipeId: null,
          name: item.name,
          quantity: item.quantity !== null ? formatQuantity(item.quantity) : null,
          unit: item.unit,
          note: item.note,
          scalable: item.scalable
        }))
      });
    }
  });
}

export async function addRecipeToShoppingListAction(formData: FormData) {
  const user = await requireUser();
  const recipeId = normalizeText(formData.get("recipeId"));
  const requestedServings = normalizePositiveInt(formData.get("servings"), 1);

  if (!recipeId) {
    redirect("/recipes?error=not-found");
  }

  const shoppingList = await prisma.shoppingList.findUnique({
    where: {
      userId: user.id
    },
    include: {
      recipes: {
        select: {
          recipeId: true,
          servings: true
        }
      }
    }
  });

  const existingSelections =
    shoppingList?.recipes.map((recipe) => ({
      recipeId: recipe.recipeId,
      servings: recipe.servings
    })) ?? [];

  const nextSelections = [
    ...existingSelections.filter((selection) => selection.recipeId !== recipeId),
    { recipeId, servings: requestedServings }
  ];

  await rebuildShoppingListFromRecipes(user.id, nextSelections);

  revalidatePath("/shopping-list");
  revalidatePath(`/recipes/${recipeId}`);
  redirect("/shopping-list?message=recipe-added");
}

export async function updateShoppingListSourcesAction(formData: FormData) {
  const user = await requireUser();
  const sourceRecipeIds = formData.getAll("sourceRecipeId").map((value) => normalizeText(value));
  const sourceServings = formData
    .getAll("sourceServings")
    .map((value) => normalizePositiveInt(value, 1));
  const selectedRecipeIds = new Set(
    formData.getAll("selectedRecipeId").map((value) => normalizeText(value))
  );

  const selections = sourceRecipeIds.flatMap((recipeId, index) => {
    if (!recipeId || !selectedRecipeIds.has(recipeId)) {
      return [];
    }

    return [
      {
        recipeId,
        servings: sourceServings[index] ?? 1
      }
    ];
  });

  await rebuildShoppingListFromRecipes(user.id, selections);

  revalidatePath("/shopping-list");
  redirect("/shopping-list?message=sources-updated");
}

export async function toggleShoppingListItemAction(formData: FormData) {
  const user = await requireUser();
  const itemId = normalizeText(formData.get("itemId"));

  if (!itemId) {
    redirect("/shopping-list");
  }

  const item = await prisma.shoppingListItem.findFirst({
    where: {
      id: itemId,
      shoppingList: {
        userId: user.id
      }
    },
    select: {
      id: true,
      checked: true
    }
  });

  if (!item) {
    redirect("/shopping-list");
  }

  await prisma.shoppingListItem.update({
    where: {
      id: item.id
    },
    data: {
      checked: !item.checked
    }
  });

  revalidatePath("/shopping-list");
  redirect("/shopping-list");
}

export async function clearCheckedItemsAction() {
  const user = await requireUser();

  await prisma.shoppingListItem.deleteMany({
    where: {
      checked: true,
      shoppingList: {
        userId: user.id
      }
    }
  });

  revalidatePath("/shopping-list");
  redirect("/shopping-list?message=checked-cleared");
}

export async function clearShoppingListAction() {
  const user = await requireUser();

  const shoppingList = await prisma.shoppingList.findUnique({
    where: {
      userId: user.id
    },
    select: {
      id: true
    }
  });

  if (shoppingList) {
    await prisma.$transaction(async (tx) => {
      await tx.shoppingListItem.deleteMany({
        where: {
          shoppingListId: shoppingList.id
        }
      });

      await tx.shoppingListRecipe.deleteMany({
        where: {
          shoppingListId: shoppingList.id
        }
      });
    });
  }

  revalidatePath("/shopping-list");
  redirect("/shopping-list?message=list-cleared");
}
