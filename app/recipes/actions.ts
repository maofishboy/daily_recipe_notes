"use server";

import { revalidatePath } from "next/cache";
import { isRedirectError } from "next/dist/client/components/redirect-error";
import { redirect } from "next/navigation";
import { DEFAULT_RECIPE_IMAGE_URL } from "@/app/recipes/recipe-form-data";
import { estimateNutritionFromRecipe } from "@/lib/ai";
import { requireUser } from "@/lib/auth";
import { deleteImageByKey, readImageFile, uploadImageFile } from "@/lib/r2";
import { prisma } from "@/lib/prisma";

type RecipeFormValues = {
  title: string;
  categoryId: string;
  description: string;
  note: string;
  servingsBase: number;
  cookTimeMinutes: number | null;
  difficulty: number | null;
  ingredients: Array<{
    name: string;
    quantity: string | null;
    unit: string | null;
    sortOrder: number;
  }>;
  steps: Array<{
    description: string;
    note: string | null;
    timerMinutes: number | null;
    sortOrder: number;
  }>;
  nutrition: {
    caloriesKcal: string | null;
    proteinG: string | null;
    fatG: string | null;
    carbsG: string | null;
  } | null;
};

function normalizeText(value: FormDataEntryValue | null) {
  return String(value ?? "").trim();
}

function normalizeOptionalText(value: FormDataEntryValue | null) {
  const text = normalizeText(value);
  return text.length > 0 ? text : null;
}

function normalizePositiveInt(
  value: FormDataEntryValue | null,
  options: { min: number; max: number; fallback?: number | null }
) {
  const raw = normalizeText(value);

  if (!raw) {
    return options.fallback ?? null;
  }

  const parsed = Number(raw);

  if (!Number.isInteger(parsed) || parsed < options.min || parsed > options.max) {
    return null;
  }

  return parsed;
}

function normalizeCheckbox(value: FormDataEntryValue | null) {
  return value === "on";
}

function normalizeRequiredText(value: FormDataEntryValue | null, errorCode: string) {
  const text = normalizeText(value);

  if (!text) {
    throw new Error(errorCode);
  }

  return text;
}

function normalizeDecimalField(
  value: FormDataEntryValue | null,
  options: { min?: number; max?: number; errorCode: string }
) {
  const raw = normalizeText(value);

  if (!raw) {
    return null;
  }

  const parsed = Number(raw);

  if (!Number.isFinite(parsed)) {
    throw new Error(options.errorCode);
  }

  if (options.min !== undefined && parsed < options.min) {
    throw new Error(options.errorCode);
  }

  if (options.max !== undefined && parsed > options.max) {
    throw new Error(options.errorCode);
  }

  return parsed.toFixed(2);
}

function buildRecipeRedirect(path: string, params: Record<string, string>) {
  return `${path}?${new URLSearchParams(params).toString()}`;
}

function getRecipeAiReturnPath(recipeId: string, formData: FormData) {
  const returnTo = normalizeText(formData.get("returnTo"));
  return returnTo === "edit" ? `/recipes/${recipeId}/edit` : `/recipes/${recipeId}`;
}

function readArray(formData: FormData, key: string) {
  return formData.getAll(key).map((value) => normalizeText(value));
}

function parseIngredients(formData: FormData) {
  const names = readArray(formData, "ingredientName");
  const quantities = readArray(formData, "ingredientQuantity");
  const units = readArray(formData, "ingredientUnit");

  return names.flatMap((name, index) => {
    const quantity = quantities[index] ?? "";
    const unit = units[index] ?? "";
    const hasAnyValue = Boolean(name || quantity || unit);

    if (!hasAnyValue) {
      return [];
    }

    if (!name) {
      throw new Error("INGREDIENT_NAME_REQUIRED");
    }

    if (quantity && !Number.isFinite(Number(quantity))) {
      throw new Error("INGREDIENT_QUANTITY_INVALID");
    }

    return [
      {
        name,
        quantity: quantity || null,
        unit: unit || null,
        sortOrder: index
      }
    ];
  });
}

function parseSteps(formData: FormData) {
  const descriptions = readArray(formData, "stepDescription");
  const timerMinutesValues = readArray(formData, "stepTimerMinutes");
  const notes = readArray(formData, "stepNote");

  return descriptions.flatMap((description, index) => {
    const timerMinutes = timerMinutesValues[index] ?? "";
    const note = notes[index] ?? "";
    const hasAnyValue = Boolean(description || timerMinutes || note);

    if (!hasAnyValue) {
      return [];
    }

    if (!description) {
      throw new Error("STEP_DESCRIPTION_REQUIRED");
    }

    if (timerMinutes) {
      const parsed = Number(timerMinutes);

      if (!Number.isInteger(parsed) || parsed < 0 || parsed > 1440) {
        throw new Error("STEP_TIMER_INVALID");
      }
    }

    return [
      {
        description,
        note: note || null,
        timerMinutes: timerMinutes ? (Number(timerMinutes) === 0 ? null : Number(timerMinutes)) : null,
        sortOrder: index
      }
    ];
  });
}

function parseNutrition(formData: FormData) {
  const caloriesKcal = normalizeDecimalField(formData.get("nutritionCaloriesKcal"), {
    min: 0,
    max: 99999,
    errorCode: "NUTRITION_CALORIES_INVALID"
  });
  const proteinG = normalizeDecimalField(formData.get("nutritionProteinG"), {
    min: 0,
    max: 9999,
    errorCode: "NUTRITION_PROTEIN_INVALID"
  });
  const fatG = normalizeDecimalField(formData.get("nutritionFatG"), {
    min: 0,
    max: 9999,
    errorCode: "NUTRITION_FAT_INVALID"
  });
  const carbsG = normalizeDecimalField(formData.get("nutritionCarbsG"), {
    min: 0,
    max: 9999,
    errorCode: "NUTRITION_CARBS_INVALID"
  });

  if (!caloriesKcal && !proteinG && !fatG && !carbsG) {
    return null;
  }

  return {
    caloriesKcal,
    proteinG,
    fatG,
    carbsG
  };
}

async function getOwnedCategoryId(userId: string, categoryId: string) {
  const category = await prisma.category.findFirst({
    where: {
      id: categoryId,
      OR: [{ isSystem: true }, { userId }]
    },
    select: {
      id: true
    }
  });

  return category?.id ?? null;
}

async function readRecipeFormValues(userId: string, formData: FormData): Promise<RecipeFormValues> {
  const title = normalizeText(formData.get("title"));
  const categoryId = normalizeText(formData.get("categoryId"));
  const description = normalizeOptionalText(formData.get("description")) ?? "";
  const note = normalizeOptionalText(formData.get("note")) ?? "";
  const servingsBase = normalizePositiveInt(formData.get("servingsBase"), {
    min: 1,
    max: 20,
    fallback: 1
  });
  const cookTimeMinutes = normalizePositiveInt(formData.get("cookTimeMinutes"), {
    min: 1,
    max: 1440,
    fallback: null
  });
  const difficulty = normalizePositiveInt(formData.get("difficulty"), {
    min: 1,
    max: 5,
    fallback: null
  });

  if (!title) {
    throw new Error("TITLE_REQUIRED");
  }

  if (title.length > 120) {
    throw new Error("TITLE_TOO_LONG");
  }

  const ownedCategoryId = await getOwnedCategoryId(userId, categoryId);

  if (!ownedCategoryId) {
    throw new Error("CATEGORY_INVALID");
  }

  return {
    title,
    categoryId: ownedCategoryId,
    description,
    note,
    servingsBase: servingsBase ?? 1,
    cookTimeMinutes,
    difficulty,
    ingredients: parseIngredients(formData),
    steps: parseSteps(formData),
    nutrition: parseNutrition(formData)
  };
}

function mapRecipeErrorToMessage(error: unknown) {
  if (!(error instanceof Error)) {
    return "儲存食譜時發生未預期錯誤，請稍後再試。";
  }

  if (error.message.startsWith("AI_REQUEST_FAILED:")) {
    return `AI 估算失敗：${error.message.replace("AI_REQUEST_FAILED:", "").trim()}`;
  }

  switch (error.message) {
    case "TITLE_REQUIRED":
      return "請填寫食譜名稱。";
    case "TITLE_TOO_LONG":
      return "食譜名稱最多 120 個字。";
    case "CATEGORY_INVALID":
      return "請選擇有效的分類。";
    case "RECIPE_NOT_FOUND":
      return "找不到這道食譜，可能已被刪除或你沒有權限。";
    case "INGREDIENT_NAME_REQUIRED":
      return "有填寫食材列時，食材名稱不能留空。";
    case "INGREDIENT_QUANTITY_INVALID":
      return "食材份量必須是有效數字。";
    case "STEP_DESCRIPTION_REQUIRED":
      return "有填寫步驟列時，步驟說明不能留空。";
    case "STEP_TIMER_INVALID":
      return "步驟計時請輸入 1 到 1440 之間的整數分鐘。";
    case "PANTRY_ITEM_INVALID":
      return "所選的調味料或工具無效，請重新整理後再試。";
    case "NUTRITION_CALORIES_INVALID":
      return "熱量必須是 0 到 99999 之間的數字。";
    case "NUTRITION_PROTEIN_INVALID":
      return "蛋白質必須是 0 到 9999 之間的數字。";
    case "NUTRITION_FAT_INVALID":
      return "脂肪必須是 0 到 9999 之間的數字。";
    case "NUTRITION_CARBS_INVALID":
      return "碳水必須是 0 到 9999 之間的數字。";
    case "AI_NUTRITION_DISABLED":
      return "你的帳號尚未啟用 AI 營養估算。";
    case "AI_API_KEY_MISSING":
      return "請先到帳號頁設定 AI API Key。";
    case "AI_INGREDIENTS_REQUIRED":
      return "至少要有一筆食材，才能讓 AI 估算營養。";
    case "AI_RESPONSE_INVALID":
      return "AI 回傳的資料格式不完整，請稍後再試。";
    case "AI_REQUEST_FAILED":
      return "AI 估算失敗，請稍後再試。";
    case "RECIPE_ID_REQUIRED":
      return "缺少食譜識別碼。";
    case "IMAGE_TYPE_INVALID":
      return "圖片格式只支援 JPG、PNG、WEBP。";
    case "IMAGE_TOO_LARGE":
      return "圖片檔案太大，請壓縮後再上傳。";
    case "R2_NOT_CONFIGURED":
      return "尚未設定 Cloudflare R2，暫時無法上傳圖片。";
    case "IMAGE_UPLOAD_FAILED":
      return "圖片上傳失敗，請稍後再試。";
    default:
      return "儲存食譜時發生錯誤，請稍後再試。";
  }
}

function rethrowRedirectError(error: unknown) {
  if (isRedirectError(error)) {
    throw error;
  }
}

export async function createRecipeAction(formData: FormData) {
  const user = await requireUser();
  const imageFile = readImageFile(formData, "image");
  const useDefaultImage = normalizeCheckbox(formData.get("useDefaultImage"));
  let recipeId = "";
  let uploadedImage: { imageKey: string; imageUrl: string } | null = null;

  try {
    const values = await readRecipeFormValues(user.id, formData);

    if (imageFile) {
      uploadedImage = await uploadImageFile({
        file: imageFile,
        folder: "recipes"
      });
    }

    const recipe = await prisma.recipe.create({
      data: {
        userId: user.id,
        title: values.title,
        categoryId: values.categoryId,
        description: values.description || null,
        note: values.note || null,
        servingsBase: values.servingsBase,
        cookTimeMinutes: values.cookTimeMinutes,
        difficulty: values.difficulty,
        imageUrl: uploadedImage?.imageUrl ?? (useDefaultImage ? DEFAULT_RECIPE_IMAGE_URL : null),
        imageKey: uploadedImage?.imageKey ?? null,
        ingredients: values.ingredients.length
          ? {
              create: values.ingredients
            }
          : undefined,
        steps: values.steps.length
          ? {
              create: values.steps
            }
          : undefined,
        nutrition: values.nutrition
          ? {
              create: {
                ...values.nutrition,
                source: "MANUAL"
              }
            }
          : undefined
      }
    });

    recipeId = recipe.id;
  } catch (error) {
    await deleteImageByKey(uploadedImage?.imageKey);

    redirect(
      buildRecipeRedirect("/recipes/new", {
        error: mapRecipeErrorToMessage(error)
      })
    );
  }

  revalidatePath("/recipes");
  revalidatePath("/");
  revalidatePath("/tools");
  redirect(`/recipes/${recipeId}?message=created`);
}

export async function updateRecipeAction(formData: FormData) {
  const user = await requireUser();
  const recipeId = normalizeText(formData.get("recipeId"));

  if (!recipeId) {
    redirect("/recipes?error=not-found");
  }

  const imageFile = readImageFile(formData, "image");
  const removeImage = normalizeCheckbox(formData.get("removeImage"));
  const useDefaultImage = normalizeCheckbox(formData.get("useDefaultImage"));
  let uploadedImage: { imageKey: string; imageUrl: string } | null = null;
  let oldImageKeyToDelete: string | null = null;

  try {
    const existingRecipe = await prisma.recipe.findFirst({
      where: {
        id: recipeId,
        userId: user.id
      },
      select: {
        id: true,
        imageKey: true,
        imageUrl: true,
        nutrition: {
          select: {
            id: true
          }
        }
      }
    });

    if (!existingRecipe) {
      throw new Error("RECIPE_NOT_FOUND");
    }

    const values = await readRecipeFormValues(user.id, formData);

    let nextImageUrl = existingRecipe.imageUrl;
    let nextImageKey = existingRecipe.imageKey;

    if (imageFile) {
      uploadedImage = await uploadImageFile({
        file: imageFile,
        folder: "recipes"
      });
      nextImageUrl = uploadedImage.imageUrl;
      nextImageKey = uploadedImage.imageKey;
      oldImageKeyToDelete = existingRecipe.imageKey;
    } else if (useDefaultImage) {
      nextImageUrl = DEFAULT_RECIPE_IMAGE_URL;
      nextImageKey = null;
      oldImageKeyToDelete = existingRecipe.imageKey;
    } else if (removeImage && existingRecipe.imageUrl) {
      nextImageUrl = null;
      nextImageKey = null;
      oldImageKeyToDelete = existingRecipe.imageKey;
    }

    await prisma.$transaction(async (tx) => {
      await tx.recipe.update({
        where: {
          id: recipeId
        },
        data: {
          title: values.title,
          categoryId: values.categoryId,
          description: values.description || null,
          note: values.note || null,
          servingsBase: values.servingsBase,
          cookTimeMinutes: values.cookTimeMinutes,
          difficulty: values.difficulty,
          imageUrl: nextImageUrl,
          imageKey: nextImageKey,
          ingredients: {
            deleteMany: {},
            create: values.ingredients
          },
          steps: {
            deleteMany: {},
            create: values.steps
          }
        }
      });

      if (values.nutrition) {
        await tx.nutrition.upsert({
          where: {
            recipeId
          },
          update: {
            ...values.nutrition,
            source: "MANUAL",
            aiModel: null
          },
          create: {
            recipeId,
            ...values.nutrition,
            source: "MANUAL"
          }
        });
      } else if (existingRecipe.nutrition) {
        await tx.nutrition.delete({
          where: {
            recipeId
          }
        });
      }
    });
  } catch (error) {
    await deleteImageByKey(uploadedImage?.imageKey);

    redirect(
      buildRecipeRedirect(`/recipes/${recipeId}/edit`, {
        error: mapRecipeErrorToMessage(error)
      })
    );
  }

  await deleteImageByKey(oldImageKeyToDelete);

  revalidatePath("/recipes");
  revalidatePath(`/recipes/${recipeId}`);
  revalidatePath(`/recipes/${recipeId}/edit`);
  revalidatePath("/");
  revalidatePath("/tools");
  redirect(`/recipes/${recipeId}?message=updated`);
}

export async function deleteRecipeAction(formData: FormData) {
  const user = await requireUser();
  const recipeId = normalizeText(formData.get("recipeId"));

  if (!recipeId) {
    redirect("/recipes?error=not-found");
  }

  const existingRecipe = await prisma.recipe.findFirst({
    where: {
      id: recipeId,
      userId: user.id
    },
    select: {
      id: true,
      imageKey: true
    }
  });

  if (!existingRecipe) {
    redirect("/recipes?error=not-found");
  }

  await prisma.recipe.delete({
    where: {
      id: existingRecipe.id
    }
  });

  await deleteImageByKey(existingRecipe.imageKey);

  revalidatePath("/recipes");
  revalidatePath("/");
  redirect("/recipes?message=deleted");
}

export async function estimateRecipeNutritionAction(formData: FormData) {
  const user = await requireUser();

  try {
    const recipeId = normalizeRequiredText(formData.get("recipeId"), "RECIPE_ID_REQUIRED");
    const returnPath = getRecipeAiReturnPath(recipeId, formData);
    const recipe = await prisma.recipe.findFirst({
      where: {
        id: recipeId,
        userId: user.id
      },
      select: {
        id: true,
        title: true,
        servingsBase: true,
        ingredients: {
          orderBy: {
            sortOrder: "asc"
          },
          select: {
            name: true,
            quantity: true,
            unit: true,
            note: true,
            scalable: true
          }
        }
      }
    });

    if (!recipe) {
      throw new Error("RECIPE_NOT_FOUND");
    }

    const aiSettings = await prisma.user.findUnique({
      where: {
        id: user.id
      },
      select: {
        aiNutritionEnabled: true,
        aiApiKeyEncrypted: true,
        aiModel: true
      }
    });

    if (!aiSettings) {
      throw new Error("AI_API_KEY_MISSING");
    }

    const estimate = await estimateNutritionFromRecipe(
      {
        title: recipe.title,
        servingsBase: recipe.servingsBase,
        ingredients: recipe.ingredients.map((ingredient) => ({
          name: ingredient.name,
          quantity: ingredient.quantity?.toString() ?? null,
          unit: ingredient.unit,
          note: ingredient.note,
          scalable: ingredient.scalable
        }))
      },
      aiSettings
    );

    redirect(
      buildRecipeRedirect(returnPath, {
        message: "ai-estimated",
        aiCaloriesKcal: estimate.caloriesKcal,
        aiProteinG: estimate.proteinG,
        aiFatG: estimate.fatG,
        aiCarbsG: estimate.carbsG,
        aiModel: estimate.model,
        ...(estimate.notes ? { aiNotes: estimate.notes } : {})
      })
    );
  } catch (error) {
    rethrowRedirectError(error);

    const recipeId = normalizeText(formData.get("recipeId"));
    const fallbackPath = recipeId ? getRecipeAiReturnPath(recipeId, formData) : "/recipes";

    redirect(
      buildRecipeRedirect(fallbackPath, {
        error: mapRecipeErrorToMessage(error)
      })
    );
  }
}

export async function saveEstimatedNutritionAction(formData: FormData) {
  const user = await requireUser();

  try {
    const recipeId = normalizeRequiredText(formData.get("recipeId"), "RECIPE_ID_REQUIRED");
    const returnPath = getRecipeAiReturnPath(recipeId, formData);
    const aiModel = normalizeRequiredText(formData.get("aiModel"), "AI_RESPONSE_INVALID");
    const caloriesKcal = normalizeDecimalField(formData.get("aiCaloriesKcal"), {
      min: 0,
      max: 99999,
      errorCode: "AI_RESPONSE_INVALID"
    });
    const proteinG = normalizeDecimalField(formData.get("aiProteinG"), {
      min: 0,
      max: 9999,
      errorCode: "AI_RESPONSE_INVALID"
    });
    const fatG = normalizeDecimalField(formData.get("aiFatG"), {
      min: 0,
      max: 9999,
      errorCode: "AI_RESPONSE_INVALID"
    });
    const carbsG = normalizeDecimalField(formData.get("aiCarbsG"), {
      min: 0,
      max: 9999,
      errorCode: "AI_RESPONSE_INVALID"
    });

    const recipe = await prisma.recipe.findFirst({
      where: {
        id: recipeId,
        userId: user.id
      },
      select: {
        id: true
      }
    });

    if (!recipe || !caloriesKcal || !proteinG || !fatG || !carbsG) {
      throw new Error("AI_RESPONSE_INVALID");
    }

    await prisma.nutrition.upsert({
      where: {
        recipeId: recipe.id
      },
      update: {
        caloriesKcal,
        proteinG,
        fatG,
        carbsG,
        source: "AI",
        aiModel
      },
      create: {
        recipeId: recipe.id,
        caloriesKcal,
        proteinG,
        fatG,
        carbsG,
        source: "AI",
        aiModel
      }
    });

    revalidatePath(`/recipes/${recipe.id}`);
    revalidatePath(`/recipes/${recipe.id}/edit`);
    redirect(`${returnPath}?message=ai-saved`);
  } catch (error) {
    rethrowRedirectError(error);

    const recipeId = normalizeText(formData.get("recipeId"));
    const fallbackPath = recipeId ? getRecipeAiReturnPath(recipeId, formData) : "/recipes";

    redirect(
      buildRecipeRedirect(fallbackPath, {
        error: mapRecipeErrorToMessage(error)
      })
    );
  }
}
