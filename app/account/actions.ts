"use server";

import { redirect } from "next/navigation";
import {
  clearSession,
  createInviteToken,
  generateTemporaryPassword,
  getInviteLink,
  getInviteTtlHours,
  hashInviteToken,
  hashPassword,
  requireAdmin,
  requireUser
} from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { deleteImageByKey, readImageFile, uploadImageFile } from "@/lib/r2";
import { encryptUserSecret } from "@/lib/user-secrets";

function normalizeText(value: FormDataEntryValue | null) {
  return String(value ?? "").trim();
}

function normalizeOptionalText(value: FormDataEntryValue | null) {
  const text = normalizeText(value);
  return text.length > 0 ? text : null;
}

function validateUsername(username: string) {
  return username.length >= 3 && username.length <= 24;
}

export async function logoutAction() {
  await clearSession();
  redirect("/login?message=logout-success");
}

export async function createInviteTokenAction(formData: FormData) {
  const admin = await requireAdmin();
  const suggestedUsername = normalizeOptionalText(formData.get("suggestedUsername"));

  if (suggestedUsername && !validateUsername(suggestedUsername)) {
    redirect("/account?error=invite-username-invalid");
  }

  const plainToken = createInviteToken();
  const expiresAt = new Date(Date.now() + getInviteTtlHours() * 60 * 60 * 1000);

  await prisma.inviteToken.create({
    data: {
      tokenHash: hashInviteToken(plainToken),
      createdByUserId: admin.id,
      expiresAt
    }
  });

  const searchParams = new URLSearchParams({
    message: "invite-created",
    invite: getInviteLink(plainToken, suggestedUsername),
    inviteMode: "self-setup"
  });

  if (suggestedUsername) {
    searchParams.set("suggestedUsername", suggestedUsername);
  }

  redirect(`/account?${searchParams.toString()}`);
}

export async function revokeInviteTokenAction(formData: FormData) {
  const admin = await requireAdmin();
  const inviteId = normalizeText(formData.get("inviteId"));

  if (!inviteId) {
    redirect("/account?error=invite-not-found");
  }

  const invite = await prisma.inviteToken.findFirst({
    where: {
      id: inviteId,
      createdByUserId: admin.id
    },
    select: {
      id: true,
      usedAt: true
    }
  });

  if (!invite) {
    redirect("/account?error=invite-not-found");
  }

  if (invite.usedAt) {
    redirect("/account?error=invite-already-used");
  }

  await prisma.inviteToken.delete({
    where: {
      id: invite.id
    }
  });

  redirect("/account?message=invite-revoked");
}

export async function createManagedUserAction(formData: FormData) {
  await requireAdmin();
  const username = normalizeText(formData.get("managedUsername"));
  const customPassword = normalizeOptionalText(formData.get("managedPassword"));

  if (!validateUsername(username)) {
    redirect("/account?error=managed-username-invalid");
  }

  const temporaryPassword = customPassword ?? generateTemporaryPassword();

  if (temporaryPassword.length < 8) {
    redirect("/account?error=managed-password-invalid");
  }

  const existingUser = await prisma.user.findUnique({
    where: {
      username
    },
    select: {
      id: true
    }
  });

  if (existingUser) {
    redirect("/account?error=managed-username-taken");
  }

  await prisma.user.create({
    data: {
      username,
      passwordHash: await hashPassword(temporaryPassword),
      mustChangePassword: true
    }
  });

  redirect(
    `/account?${new URLSearchParams({
      message: "managed-user-created",
      managedUsername: username,
      managedPassword: temporaryPassword
    }).toString()}`
  );
}

export async function deleteManagedUserAction(formData: FormData) {
  const admin = await requireAdmin();
  const targetUserId = normalizeText(formData.get("targetUserId"));

  if (!targetUserId) {
    redirect("/account?error=user-not-found");
  }

  if (targetUserId === admin.id) {
    redirect("/account?error=cannot-delete-self");
  }

  const targetUser = await prisma.user.findUnique({
    where: {
      id: targetUserId
    },
    select: {
      id: true,
      role: true
    }
  });

  if (!targetUser) {
    redirect("/account?error=user-not-found");
  }

  if (targetUser.role === "ADMIN") {
    redirect("/account?error=cannot-delete-admin");
  }

  await prisma.user.delete({
    where: {
      id: targetUser.id
    }
  });

  redirect("/account?message=user-deleted");
}

export async function toggleAiNutritionAction(formData: FormData) {
  const user = await requireUser();
  const nextEnabled = normalizeText(formData.get("nextAiNutritionEnabled")) === "true";

  const currentUser = await prisma.user.findUnique({
    where: {
      id: user.id
    },
    select: {
      aiApiKeyEncrypted: true
    }
  });

  if (!currentUser) {
    redirect("/login");
  }

  if (nextEnabled && !currentUser.aiApiKeyEncrypted) {
    redirect("/account?error=ai-api-key-required");
  }

  await prisma.user.update({
    where: {
      id: user.id
    },
    data: {
      aiNutritionEnabled: nextEnabled
    }
  });

  redirect(`/account?message=${nextEnabled ? "ai-enabled" : "ai-disabled"}`);
}

export async function clearAiApiKeyAction() {
  const user = await requireUser();

  await prisma.user.update({
    where: {
      id: user.id
    },
    data: {
      aiApiKeyEncrypted: null,
      aiNutritionEnabled: false
    }
  });

  redirect("/account?message=ai-api-key-cleared");
}

export async function completeFirstLoginPasswordAction(formData: FormData) {
  const user = await requireUser({ allowPasswordSetup: true });
  const password = String(formData.get("password") ?? "");
  const confirmPassword = String(formData.get("confirmPassword") ?? "");

  if (!user.mustChangePassword) {
    redirect("/recipes");
  }

  if (password.length < 8) {
    redirect("/account/first-login?error=password-too-short");
  }

  if (password !== confirmPassword) {
    redirect("/account/first-login?error=password-mismatch");
  }

  await prisma.user.update({
    where: {
      id: user.id
    },
    data: {
      passwordHash: await hashPassword(password),
      mustChangePassword: false
    }
  });

  redirect("/recipes?message=password-updated");
}

export async function updateAiSettingsAction(formData: FormData) {
  const user = await requireUser();
  const aiApiKey = normalizeOptionalText(formData.get("aiApiKey"));
  const aiModel = normalizeOptionalText(formData.get("aiModel"));

  if (aiModel && aiModel.length > 120) {
    redirect("/account?error=ai-model-too-long");
  }

  const currentUser = await prisma.user.findUnique({
    where: {
      id: user.id
    },
    select: {
      aiApiKeyEncrypted: true,
      aiNutritionEnabled: true
    }
  });

  if (!currentUser) {
    redirect("/login");
  }

  let nextEncryptedApiKey = currentUser.aiApiKeyEncrypted;

  if (aiApiKey) {
    nextEncryptedApiKey = encryptUserSecret(aiApiKey);
  }

  if (currentUser.aiNutritionEnabled && !nextEncryptedApiKey) {
    redirect("/account?error=ai-api-key-required");
  }

  await prisma.user.update({
    where: {
      id: user.id
    },
    data: {
      aiApiKeyEncrypted: nextEncryptedApiKey,
      aiModel: aiModel || null
    }
  });

  redirect("/account?message=ai-settings-saved");
}

export async function removeHomeCoverAction() {
  const user = await requireUser();

  const currentUser = await prisma.user.findUnique({
    where: {
      id: user.id
    },
    select: {
      homeCoverImageKey: true
    }
  });

  if (!currentUser) {
    redirect("/login");
  }

  if (!currentUser.homeCoverImageKey) {
    redirect("/account");
  }

  await prisma.user.update({
    where: {
      id: user.id
    },
    data: {
      homeCoverImageKey: null,
      homeCoverImageUrl: null
    }
  });

  await deleteImageByKey(currentUser.homeCoverImageKey);

  redirect("/account?message=cover-cleared");
}

export async function updateHomeCoverAction(formData: FormData) {
  const user = await requireUser();
  const imageFile = readImageFile(formData, "coverImage");
  let uploadedImage: { imageKey: string; imageUrl: string } | null = null;
  let oldImageKeyToDelete: string | null = null;

  try {
    const currentUser = await prisma.user.findUnique({
      where: {
        id: user.id
      },
      select: {
        homeCoverImageKey: true,
        homeCoverImageUrl: true
      }
    });

    if (!currentUser) {
      redirect("/login");
    }

    let nextImageKey = currentUser.homeCoverImageKey;
    let nextImageUrl = currentUser.homeCoverImageUrl;

    if (imageFile) {
      uploadedImage = await uploadImageFile({
        file: imageFile,
        folder: "pantry"
      });
      nextImageKey = uploadedImage.imageKey;
      nextImageUrl = uploadedImage.imageUrl;
      oldImageKeyToDelete = currentUser.homeCoverImageKey;
    }

    await prisma.user.update({
      where: {
        id: user.id
      },
      data: {
        homeCoverImageKey: nextImageKey,
        homeCoverImageUrl: nextImageUrl
      }
    });
  } catch (error) {
    await deleteImageByKey(uploadedImage?.imageKey);

    if (error instanceof Error) {
      switch (error.message) {
        case "IMAGE_TYPE_INVALID":
          redirect("/account?error=cover-image-type-invalid");
        case "IMAGE_TOO_LARGE":
          redirect("/account?error=cover-image-too-large");
        case "R2_NOT_CONFIGURED":
          redirect("/account?error=cover-r2-not-configured");
        case "IMAGE_UPLOAD_FAILED":
          redirect("/account?error=cover-image-upload-failed");
        default:
          break;
      }
    }

    redirect("/account?error=cover-image-upload-failed");
  }

  await deleteImageByKey(oldImageKeyToDelete);

  redirect("/account?message=cover-saved");
}
