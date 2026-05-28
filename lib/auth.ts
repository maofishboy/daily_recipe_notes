import "server-only";

import { randomBytes, createHash } from "node:crypto";
import { compare, hash } from "bcryptjs";
import { SignJWT, jwtVerify } from "jose";
import type { UserRole } from "@prisma/client";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";

const SESSION_COOKIE_NAME = "drn_session";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 14;
const DEFAULT_APP_URL = "http://localhost:3000";

type SessionPayload = {
  sub: string;
  username: string;
  role: UserRole;
};

function getSessionSecret() {
  const secret = process.env.AUTH_SECRET || "dev-auth-secret-change-before-production";
  return new TextEncoder().encode(secret);
}

async function signSessionToken(payload: SessionPayload) {
  return new SignJWT({
    username: payload.username,
    role: payload.role
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(payload.sub)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_MAX_AGE_SECONDS}s`)
    .sign(getSessionSecret());
}

export async function setSession(payload: SessionPayload) {
  const token = await signSessionToken(payload);
  const cookieStore = await cookies();

  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS
  });
}

export async function clearSession() {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
}

export async function getSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;

  if (!token) {
    return null;
  }

  try {
    const { payload } = await jwtVerify(token, getSessionSecret());

    if (!payload.sub || typeof payload.username !== "string" || typeof payload.role !== "string") {
      return null;
    }

    return {
      userId: payload.sub,
      username: payload.username,
      role: payload.role as UserRole
    };
  } catch {
    return null;
  }
}

export async function getCurrentUser() {
  const session = await getSession();

  if (!session) {
    return null;
  }

  const user = await prisma.user.findUnique({
    where: {
      id: session.userId
    },
    select: {
      id: true,
      username: true,
      role: true,
      mustChangePassword: true,
      aiNutritionEnabled: true,
      aiModel: true,
      aiApiKeyEncrypted: true,
      createdAt: true,
      updatedAt: true,
      homeCoverImageUrl: true
    }
  });

  if (!user) {
    return null;
  }

  return {
    ...user,
    aiApiKeyConfigured: Boolean(user.aiApiKeyEncrypted)
  };
}

export async function requireUser(options?: { allowPasswordSetup?: boolean }) {
  const user = await getCurrentUser();

  if (!user) {
    redirect("/login");
  }

  if (user.mustChangePassword && !options?.allowPasswordSetup) {
    redirect("/account/first-login");
  }

  return user;
}

export async function requireAdmin() {
  const user = await requireUser();

  if (user.role !== "ADMIN") {
    redirect("/account?error=admin-only");
  }

  return user;
}

export async function hashPassword(password: string) {
  return hash(password, 12);
}

export async function verifyPassword(password: string, passwordHash: string) {
  return compare(password, passwordHash);
}

export function createInviteToken() {
  return randomBytes(24).toString("hex");
}

export function hashInviteToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function getInviteTtlHours() {
  const ttl = Number(process.env.INVITE_TOKEN_TTL_HOURS ?? "24");
  return Number.isFinite(ttl) && ttl > 0 ? ttl : 24;
}

export function getInviteLink(token: string, suggestedUsername?: string | null) {
  const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || DEFAULT_APP_URL).replace(/\/$/, "");
  const searchParams = new URLSearchParams({ token });

  if (suggestedUsername) {
    searchParams.set("username", suggestedUsername);
  }

  return `${baseUrl}/register?${searchParams.toString()}`;
}

export function generateTemporaryPassword() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const bytes = randomBytes(12);

  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
}

export async function ensureShoppingList(userId: string) {
  await prisma.shoppingList.upsert({
    where: {
      userId
    },
    update: {},
    create: {
      userId,
      name: "我的購物清單"
    }
  });
}
