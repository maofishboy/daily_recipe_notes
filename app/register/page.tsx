import Link from "next/link";
import { registerAction } from "@/app/register/actions";
import { hashInviteToken } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

function readParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function RegisterPage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const token = readParam(params.token) ?? "";
  const error = readParam(params.error);
  const suggestedUsername = readParam(params.username) ?? "";

  const tokenRecord = token
    ? await prisma.inviteToken.findUnique({
        where: {
          tokenHash: hashInviteToken(token)
        },
        select: {
          expiresAt: true,
          usedAt: true,
          createdByUser: {
            select: {
              username: true
            }
          }
        }
      })
    : null;

  const isValid = tokenRecord ? !tokenRecord.usedAt && tokenRecord.expiresAt > new Date() : false;

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md items-center px-4 py-10">
      <section className="soft-panel w-full rounded-panel p-6">
        <p className="eyebrow">Register</p>
        <h1 className="mt-2 text-2xl font-semibold">使用邀請建立帳號</h1>
        <p className="mt-4 text-sm leading-7 text-[var(--muted)]">
          邀請連結有效時，設定帳號與密碼後就能登入自己的食譜空間。
        </p>

        {!token ? (
          <div className="status-warning mt-5">網址中沒有邀請 token。請使用管理員提供的完整邀請連結。</div>
        ) : null}

        {token && !isValid ? (
          <div className="status-danger mt-5">
            這個邀請連結已失效或已被使用。請向管理員索取新的邀請連結。
          </div>
        ) : null}

        {error ? <div className="status-danger mt-5">{error}</div> : null}

        {tokenRecord && isValid ? (
          <div className="status-success mt-5">
            <p>邀請建立者：{tokenRecord.createdByUser.username}</p>
            <p className="mt-2">
              有效期限：
              {new Intl.DateTimeFormat("zh-TW", {
                dateStyle: "medium",
                timeStyle: "short"
              }).format(tokenRecord.expiresAt)}
            </p>
          </div>
        ) : null}

        {token && isValid ? (
          <form action={registerAction} className="mt-6 space-y-4">
            <input type="hidden" name="token" value={token} />
            <input type="hidden" name="suggestedUsername" value={suggestedUsername} />

            <label className="block">
              <span className="field-label">帳號</span>
              <input
                name="username"
                type="text"
                minLength={3}
                maxLength={24}
                autoComplete="username"
                defaultValue={suggestedUsername}
                className="form-control"
                placeholder="3 到 24 個字"
                required
              />
            </label>

            <label className="block">
              <span className="field-label">密碼</span>
              <input
                name="password"
                type="password"
                minLength={8}
                autoComplete="new-password"
                className="form-control"
                placeholder="至少 8 個字"
                required
              />
            </label>

            <label className="block">
              <span className="field-label">再次輸入密碼</span>
              <input
                name="confirmPassword"
                type="password"
                minLength={8}
                autoComplete="new-password"
                className="form-control"
                placeholder="再輸入一次密碼"
                required
              />
            </label>

            <button type="submit" className="btn-primary w-full">
              建立帳號
            </button>
          </form>
        ) : null}

        <Link href="/login" className="mt-6 inline-block text-sm font-semibold text-[var(--accent)]">
          返回登入
        </Link>
      </section>
    </main>
  );
}
