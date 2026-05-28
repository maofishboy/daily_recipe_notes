"use server";

import { PantryItemType } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { deleteImageByKey, readImageFile, uploadImageFile } from "@/lib/r2";
import { prisma } from "@/lib/prisma";

type TypeQuery = "seasoning" | "tool";

function normalizeText(value: FormDataEntryValue | null) {
  return String(value ?? "").trim();
}

function normalizeOptionalText(value: FormDataEntryValue | null) {
  const text = normalizeText(value);
  return text.length > 0 ? text : null;
}

function normalizeCheckbox(value: FormDataEntryValue | null) {
  return value === "on";
}

function parseTypeQuery(value: FormDataEntryValue | null): TypeQuery {
  return normalizeText(value) === "tool" ? "tool" : "seasoning";
}

function getEnumType(typeQuery: TypeQuery) {
  return typeQuery === "tool" ? PantryItemType.TOOL : PantryItemType.SEASONING;
}

function buildToolsRedirect(typeQuery: TypeQuery, params?: Record<string, string>) {
  const searchParams = new URLSearchParams();
  searchParams.set("type", typeQuery);

  Object.entries(params ?? {}).forEach(([key, value]) => {
    if (value) {
      searchParams.set(key, value);
    }
  });

  return `/tools?${searchParams.toString()}`;
}

function validateLinkUrl(linkUrl: string | null) {
  if (!linkUrl) {
    return null;
  }

  try {
    const parsed = new URL(linkUrl);

    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }

    return parsed.toString();
  } catch {
    return null;
  }
}

function mapPantryErrorToCode(error: unknown) {
  if (!(error instanceof Error)) {
    return "not-found";
  }

  switch (error.message) {
    case "IMAGE_TYPE_INVALID":
      return "image-type-invalid";
    case "IMAGE_TOO_LARGE":
      return "image-too-large";
    case "R2_NOT_CONFIGURED":
      return "r2-not-configured";
    case "IMAGE_UPLOAD_FAILED":
      return "image-upload-failed";
    default:
      return "not-found";
  }
}

async function readSelectedRecipeIds(userId: string, formData: FormData) {
  const recipeIds = formData
    .getAll("linkedRecipeId")
    .map((value) => normalizeText(value))
    .filter(Boolean);

  if (recipeIds.length === 0) {
    return [];
  }

  const ownedRecipes = await prisma.recipe.findMany({
    where: {
      userId,
      id: {
        in: recipeIds
      }
    },
    select: {
      id: true
    }
  });

  return ownedRecipes.map((recipe) => recipe.id);
}

export async function createPantryItemAction(formData: FormData) {
  const user = await requireUser();
  const typeQuery = parseTypeQuery(formData.get("type"));
  const type = getEnumType(typeQuery);
  const name = normalizeText(formData.get("name"));
  const description = normalizeOptionalText(formData.get("description"));
  const brand = normalizeOptionalText(formData.get("brand"));
  const usage = normalizeOptionalText(formData.get("usage"));
  const note = normalizeOptionalText(formData.get("note"));
  const rawLinkUrl = normalizeOptionalText(formData.get("linkUrl"));
  const linkUrl = validateLinkUrl(rawLinkUrl);
  const imageFile = readImageFile(formData, "image");
  let uploadedImage: { imageKey: string; imageUrl: string } | null = null;

  if (!name) {
    redirect(buildToolsRedirect(typeQuery, { error: "name-required" }));
  }

  if (rawLinkUrl && !linkUrl) {
    redirect(buildToolsRedirect(typeQuery, { error: "invalid-link" }));
  }

  try {
    const recipeIds = await readSelectedRecipeIds(user.id, formData);

    if (imageFile) {
      uploadedImage = await uploadImageFile({
        file: imageFile,
        folder: "pantry"
      });
    }

    const pantryItem = await prisma.pantryItem.create({
      data: {
        userId: user.id,
        type,
        name,
        description,
        brand,
        usage,
        note,
        linkUrl,
        imageUrl: uploadedImage?.imageUrl ?? null,
        imageKey: uploadedImage?.imageKey ?? null
      }
    });

    if (recipeIds.length > 0) {
      await prisma.recipePantryItem.createMany({
        data: recipeIds.map((recipeId, index) => ({
          recipeId,
          pantryItemId: pantryItem.id,
          sortOrder: index
        }))
      });
    }
  } catch (error) {
    await deleteImageByKey(uploadedImage?.imageKey);
    redirect(buildToolsRedirect(typeQuery, { error: mapPantryErrorToCode(error) }));
  }

  revalidatePath("/tools");
  revalidatePath("/account");
  revalidatePath("/recipes");
  redirect(buildToolsRedirect(typeQuery, { message: "created" }));
}

export async function updatePantryItemAction(formData: FormData) {
  const user = await requireUser();
  const itemId = normalizeText(formData.get("itemId"));
  const typeQuery = parseTypeQuery(formData.get("type"));
  const type = getEnumType(typeQuery);
  const name = normalizeText(formData.get("name"));
  const description = normalizeOptionalText(formData.get("description"));
  const brand = normalizeOptionalText(formData.get("brand"));
  const usage = normalizeOptionalText(formData.get("usage"));
  const note = normalizeOptionalText(formData.get("note"));
  const rawLinkUrl = normalizeOptionalText(formData.get("linkUrl"));
  const linkUrl = validateLinkUrl(rawLinkUrl);
  const imageFile = readImageFile(formData, "image");
  const removeImage = normalizeCheckbox(formData.get("removeImage"));
  let uploadedImage: { imageKey: string; imageUrl: string } | null = null;
  let oldImageKeyToDelete: string | null = null;

  if (!itemId) {
    redirect(buildToolsRedirect(typeQuery, { error: "not-found" }));
  }

  if (!name) {
    redirect(buildToolsRedirect(typeQuery, { error: "name-required", edit: itemId }));
  }

  if (rawLinkUrl && !linkUrl) {
    redirect(buildToolsRedirect(typeQuery, { error: "invalid-link", edit: itemId }));
  }

  const item = await prisma.pantryItem.findFirst({
    where: {
      id: itemId,
      userId: user.id
    },
    select: {
      id: true,
      imageKey: true,
      imageUrl: true
    }
  });

  if (!item) {
    redirect(buildToolsRedirect(typeQuery, { error: "not-found" }));
  }

  try {
    const recipeIds = await readSelectedRecipeIds(user.id, formData);
    let nextImageUrl = item.imageUrl;
    let nextImageKey = item.imageKey;

    if (imageFile) {
      uploadedImage = await uploadImageFile({
        file: imageFile,
        folder: "pantry"
      });
      nextImageUrl = uploadedImage.imageUrl;
      nextImageKey = uploadedImage.imageKey;
      oldImageKeyToDelete = item.imageKey;
    } else if (removeImage && item.imageKey) {
      nextImageUrl = null;
      nextImageKey = null;
      oldImageKeyToDelete = item.imageKey;
    }

    await prisma.$transaction(async (tx) => {
      await tx.pantryItem.update({
        where: {
          id: item.id
        },
        data: {
          type,
          name,
          description,
          brand,
          usage,
          note,
          linkUrl,
          imageUrl: nextImageUrl,
          imageKey: nextImageKey
        }
      });

      await tx.recipePantryItem.deleteMany({
        where: {
          pantryItemId: item.id
        }
      });

      if (recipeIds.length > 0) {
        await tx.recipePantryItem.createMany({
          data: recipeIds.map((recipeId, index) => ({
            recipeId,
            pantryItemId: item.id,
            sortOrder: index
          }))
        });
      }
    });
  } catch (error) {
    await deleteImageByKey(uploadedImage?.imageKey);
    redirect(buildToolsRedirect(typeQuery, { error: mapPantryErrorToCode(error), edit: itemId }));
  }

  await deleteImageByKey(oldImageKeyToDelete);

  revalidatePath("/tools");
  revalidatePath("/account");
  revalidatePath("/recipes");
  redirect(buildToolsRedirect(typeQuery, { message: "updated" }));
}

export async function deletePantryItemAction(formData: FormData) {
  const user = await requireUser();
  const itemId = normalizeText(formData.get("itemId"));
  const typeQuery = parseTypeQuery(formData.get("type"));

  if (!itemId) {
    redirect(buildToolsRedirect(typeQuery, { error: "not-found" }));
  }

  const item = await prisma.pantryItem.findFirst({
    where: {
      id: itemId,
      userId: user.id
    },
    select: {
      id: true,
      imageKey: true
    }
  });

  if (!item) {
    redirect(buildToolsRedirect(typeQuery, { error: "not-found" }));
  }

  await prisma.pantryItem.delete({
    where: {
      id: item.id
    }
  });

  await deleteImageByKey(item.imageKey);

  revalidatePath("/tools");
  revalidatePath("/account");
  revalidatePath("/recipes");
  redirect(buildToolsRedirect(typeQuery, { message: "deleted" }));
}
