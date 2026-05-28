"use server";

import { redirect } from "next/navigation";
import { ensureShoppingList, setSession, verifyPassword } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

function getLoginRedirect(params: Record<string, string>) {
  return `/login?${new URLSearchParams(params).toString()}`;
}

export async function loginAction(formData: FormData) {
  const username = String(formData.get("username") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  if (!username || !password) {
    redirect(getLoginRedirect({ error: "請輸入帳號與密碼" }));
  }

  const user = await prisma.user.findUnique({
    where: {
      username
    }
  });

  if (!user) {
    redirect(getLoginRedirect({ error: "帳號或密碼錯誤" }));
  }

  const isValid = await verifyPassword(password, user.passwordHash);

  if (!isValid) {
    redirect(getLoginRedirect({ error: "帳號或密碼錯誤" }));
  }

  await ensureShoppingList(user.id);
  await setSession({
    sub: user.id,
    username: user.username,
    role: user.role
  });

  if (user.mustChangePassword) {
    redirect("/account/first-login?message=temporary-password");
  }

  redirect("/recipes?message=login-success");
}
