import Link from "next/link";
import { redirect } from "next/navigation";
import { loginAction } from "@/app/login/actions";
import { getCurrentUser } from "@/lib/auth";

function readParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function LoginPage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const currentUser = await getCurrentUser();

  if (currentUser) {
    redirect(currentUser.mustChangePassword ? "/account/first-login" : "/recipes");
  }

  const params = await searchParams;
  const error = readParam(params.error);
  const message = readParam(params.message);

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md items-center px-4 py-10">
      <section className="soft-panel w-full rounded-panel p-6">
        <p className="eyebrow">Login</p>
        <h1 className="mt-2 text-2xl font-semibold">登入 Daily Recipe Notes</h1>
        <p className="mt-4 text-sm leading-7 text-[var(--muted)]">
          登入後可以管理自己的食譜、採買清單、Cooking Mode 與廚房工具。
        </p>

        {message === "logout-success" ? (
          <div className="status-success mt-5">已登出，之後可以再回來繼續管理食譜。</div>
        ) : null}

        {error ? <div className="status-danger mt-5">{error}</div> : null}

        <form action={loginAction} className="mt-6 space-y-4">
          <label className="block">
            <span className="field-label">帳號</span>
            <input
              name="username"
              type="text"
              autoComplete="username"
              className="form-control"
              placeholder="輸入帳號"
              required
            />
          </label>

          <label className="block">
            <span className="field-label">密碼</span>
            <input
              name="password"
              type="password"
              autoComplete="current-password"
              className="form-control"
              placeholder="輸入密碼"
              required
            />
          </label>

          <button type="submit" className="btn-primary w-full">
            登入
          </button>
        </form>

        <Link href="/" className="mt-6 inline-block text-sm font-semibold text-[var(--accent)]">
          返回首頁
        </Link>
      </section>
    </main>
  );
}
