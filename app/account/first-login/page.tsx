import { redirect } from "next/navigation";
import { completeFirstLoginPasswordAction } from "@/app/account/actions";
import { requireUser } from "@/lib/auth";

function readParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function getErrorMessage(error: string | undefined) {
  switch (error) {
    case "password-too-short":
      return "密碼至少需要 8 個字。";
    case "password-mismatch":
      return "兩次輸入的密碼不一致。";
    default:
      return null;
  }
}

export default async function FirstLoginPasswordPage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser({ allowPasswordSetup: true });
  const params = await searchParams;
  const message = readParam(params.message);
  const error = readParam(params.error);
  const errorMessage = getErrorMessage(error);

  if (!user.mustChangePassword) {
    redirect("/recipes");
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md items-center px-4 py-10">
      <section className="soft-panel w-full rounded-panel p-6">
        <p className="eyebrow">First Login</p>
        <h1 className="mt-2 text-2xl font-semibold">首次登入請設定新密碼</h1>
        <p className="mt-4 text-sm leading-7 text-[var(--muted)]">
          這個帳號使用臨時密碼登入。請先設定自己的新密碼，之後就能進入食譜庫。
        </p>

        {message === "temporary-password" ? (
          <div className="status-warning mt-5">你正在使用臨時密碼，請完成新密碼設定。</div>
        ) : null}

        {errorMessage ? <div className="status-danger mt-5">{errorMessage}</div> : null}

        <form action={completeFirstLoginPasswordAction} className="mt-6 space-y-4">
          <label className="block">
            <span className="field-label">新密碼</span>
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
            <span className="field-label">再次輸入新密碼</span>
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
            儲存密碼並繼續
          </button>
        </form>
      </section>
    </main>
  );
}
