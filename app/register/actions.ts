"use server";

import { redirect } from "next/navigation";
import { ensureShoppingList, hashInviteToken, hashPassword, setSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

function getRegisterRedirect(
  token: string,
  params: Record<string, string>,
  suggestedUsername?: string | null
) {
  const searchParams = new URLSearchParams({
    token,
    ...params
  });

  if (suggestedUsername) {
    searchParams.set("username", suggestedUsername);
  }

  return `/register?${searchParams.toString()}`;
}

export async function registerAction(formData: FormData) {
  const token = String(formData.get("token") ?? "").trim();
  const username = String(formData.get("username") ?? "").trim();
  const suggestedUsername = String(formData.get("suggestedUsername") ?? "").trim() || null;
  const password = String(formData.get("password") ?? "");
  const confirmPassword = String(formData.get("confirmPassword") ?? "");

  if (!token) {
    redirect("/register?error=missing-token");
  }

  if (!username || username.length < 3 || username.length > 24) {
    redirect(getRegisterRedirect(token, { error: "帳號需為 3 到 24 個字元" }, suggestedUsername));
  }

  if (password.length < 8) {
    redirect(getRegisterRedirect(token, { error: "密碼至少需要 8 個字元" }, suggestedUsername));
  }

  if (password !== confirmPassword) {
    redirect(getRegisterRedirect(token, { error: "兩次輸入的密碼不一致" }, suggestedUsername));
  }

  const tokenRecord = await prisma.inviteToken.findUnique({
    where: {
      tokenHash: hashInviteToken(token)
    }
  });

  if (!tokenRecord || tokenRecord.usedAt || tokenRecord.expiresAt <= new Date()) {
    redirect(getRegisterRedirect(token, { error: "邀請連結無效或已過期" }, suggestedUsername));
  }

  const passwordHash = await hashPassword(password);

  try {
    const user = await prisma.$transaction(async (tx) => {
      const existingUser = await tx.user.findUnique({
        where: {
          username
        }
      });

      if (existingUser) {
        throw new Error("USERNAME_TAKEN");
      }

      const createdUser = await tx.user.create({
        data: {
          username,
          passwordHash,
          mustChangePassword: false
        }
      });

      await tx.inviteToken.update({
        where: {
          id: tokenRecord.id
        },
        data: {
          usedByUserId: createdUser.id,
          usedAt: new Date()
        }
      });

      return createdUser;
    });

    await ensureShoppingList(user.id);
    await setSession({
      sub: user.id,
      username: user.username,
      role: user.role
    });
  } catch (error) {
    if (error instanceof Error && error.message === "USERNAME_TAKEN") {
      redirect(getRegisterRedirect(token, { error: "這個帳號名稱已被使用" }, suggestedUsername));
    }

    throw error;
  }

  redirect("/account?message=register-success");
}
