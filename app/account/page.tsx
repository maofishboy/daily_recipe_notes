import {
  clearAiApiKeyAction,
  createInviteTokenAction,
  createManagedUserAction,
  deleteManagedUserAction,
  logoutAction,
  revokeInviteTokenAction,
  toggleAiNutritionAction,
  updateAiSettingsAction
} from "@/app/account/actions";
import { SubmitCheckbox } from "@/app/ui/submit-checkbox";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

function readParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function getAccountErrorMessage(error: string | undefined) {
  switch (error) {
    case "admin-only":
      return "只有管理員可以使用這個功能。";
    case "ai-model-too-long":
      return "AI model 名稱不可超過 120 個字。";
    case "ai-api-key-required":
      return "啟用 AI 營養估算前，請先設定 API key。";
    case "invite-username-invalid":
      return "邀請帳號建議名稱需為 3 到 24 個字。";
    case "managed-username-invalid":
      return "成員帳號需為 3 到 24 個字。";
    case "managed-password-invalid":
      return "密碼至少需要 8 個字。";
    case "managed-username-taken":
      return "這個帳號名稱已被使用。";
    case "invite-not-found":
      return "找不到這個邀請。";
    case "invite-already-used":
      return "這個邀請已經被使用。";
    case "user-not-found":
      return "找不到這個成員。";
    case "cannot-delete-self":
      return "不能刪除目前登入中的管理員帳號。";
    case "cannot-delete-admin":
      return "不能刪除管理員帳號。";
    default:
      return null;
  }
}

function getInviteStatusLabel(token: { usedAt: Date | null; expiresAt: Date }) {
  if (token.usedAt) {
    return "已使用";
  }

  if (token.expiresAt <= new Date()) {
    return "已過期";
  }

  return "有效";
}

export default async function AccountPage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const params = await searchParams;
  const invite = readParam(params.invite);
  const inviteMode = readParam(params.inviteMode);
  const suggestedUsername = readParam(params.suggestedUsername) ?? "";
  const managedUsername = readParam(params.managedUsername) ?? "";
  const managedPassword = readParam(params.managedPassword) ?? "";
  const message = readParam(params.message);
  const error = readParam(params.error);
  const errorMessage = getAccountErrorMessage(error);
  const [recipeCount, stockCount, inviteTokens, members] = await Promise.all([
    prisma.recipe.count({
      where: {
        userId: user.id
      }
    }),
    prisma.pantryItem.count({
      where: {
        userId: user.id
      }
    }),
    user.role === "ADMIN"
      ? prisma.inviteToken.findMany({
          where: {
            createdByUserId: user.id
          },
          orderBy: {
            createdAt: "desc"
          },
          take: 12,
          select: {
            id: true,
            expiresAt: true,
            usedAt: true,
            createdAt: true,
            usedByUser: {
              select: {
                username: true
              }
            }
          }
        })
      : Promise.resolve([]),
    user.role === "ADMIN"
      ? prisma.user.findMany({
          orderBy: [{ role: "asc" }, { createdAt: "asc" }],
          select: {
            id: true,
            username: true,
            role: true,
            mustChangePassword: true,
            _count: {
              select: {
                recipes: true
              }
            }
          }
        })
      : Promise.resolve([])
  ]);

  const successMessages: Record<string, string> = {
    "login-success": "登入成功。",
    "register-success": "帳號已建立，現在可以開始使用。",
    "ai-settings-saved": "AI 設定已儲存。",
    "ai-enabled": "AI 營養估算已啟用。",
    "ai-disabled": "AI 營養估算已停用。",
    "ai-api-key-cleared": "AI API key 已清除。",
    "invite-created": inviteMode === "self-setup" ? "邀請連結已建立。" : "邀請已建立。",
    "managed-user-created": "成員帳號已建立。",
    "invite-revoked": "邀請已撤銷。",
    "user-deleted": "成員已刪除。"
  };

  return (
    <main className="page-shell-narrow">
      <section className="soft-panel rounded-panel p-5 md:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="eyebrow">Account</p>
            <h1 className="mt-2 text-3xl font-semibold">帳號設定</h1>
            <p className="mt-4 max-w-3xl text-sm leading-7 text-[var(--muted)]">
              這裡只保留帳號、AI 與管理員設定。首頁封面功能已移除，避免帳號頁承載不必要的食譜內容。
            </p>
          </div>

          <form action={logoutAction}>
            <button type="submit" className="btn-secondary">
              登出
            </button>
          </form>
        </div>

        {message && successMessages[message] ? (
          <div className="status-success mt-5">{successMessages[message]}</div>
        ) : null}

        {errorMessage ? <div className="status-danger mt-5">{errorMessage}</div> : null}

        <div className="mt-6 grid gap-4 md:grid-cols-3">
          <article className="card-small p-4">
            <p className="text-sm text-[var(--muted)]">目前帳號</p>
            <h2 className="mt-2 text-xl font-semibold">{user.username}</h2>
            <p className="mt-3 text-sm text-[var(--muted)]">
              {user.role === "ADMIN" ? "管理員" : "一般使用者"}
            </p>
          </article>

          <article className="card-small p-4">
            <p className="text-sm text-[var(--muted)]">食譜數量</p>
            <h2 className="mt-2 text-xl font-semibold">{recipeCount}</h2>
            <p className="mt-3 text-sm text-[var(--muted)]">目前帳號建立的食譜總數。</p>
          </article>

          <article className="card-small p-4">
            <p className="text-sm text-[var(--muted)]">廚房工具</p>
            <h2 className="mt-2 text-xl font-semibold">{stockCount}</h2>
            <p className="mt-3 text-sm text-[var(--muted)]">調味料與烹具總數。</p>
          </article>
        </div>
      </section>

      <section className="mt-6 soft-panel rounded-panel p-5 md:p-6">
        <div>
          <p className="eyebrow">AI Settings</p>
          <h2 className="mt-2 text-2xl font-semibold">AI 營養估算</h2>
          <p className="mt-3 text-sm leading-7 text-[var(--muted)]">
            AI 只輔助估算營養資訊，不會取代你手動確認的食材與份量。
          </p>
        </div>

        <div className="mt-6 grid gap-4 md:grid-cols-3">
          <article className="card-small p-4">
            <p className="text-sm text-[var(--muted)]">AI 狀態</p>
            <h3 className="mt-2 text-xl font-semibold">
              {user.aiNutritionEnabled ? "已啟用" : "未啟用"}
            </h3>
          </article>

          <article className="card-small p-4">
            <p className="text-sm text-[var(--muted)]">API Key</p>
            <h3 className="mt-2 text-xl font-semibold">
              {user.aiApiKeyConfigured ? "已設定" : "未設定"}
            </h3>
          </article>

          <article className="card-small p-4">
            <p className="text-sm text-[var(--muted)]">Model</p>
            <h3 className="mt-2 break-words text-xl font-semibold">{user.aiModel || "gpt-4.1-mini"}</h3>
          </article>
        </div>

        <div className="mt-6 grid gap-6 lg:grid-cols-[0.82fr_1.18fr]">
          <div className="space-y-4">
            <form action={toggleAiNutritionAction}>
              <input
                type="hidden"
                name="nextAiNutritionEnabled"
                value={user.aiNutritionEnabled ? "false" : "true"}
              />
              <SubmitCheckbox
                checked={user.aiNutritionEnabled}
                kind="switch"
                label="啟用 AI 營養估算"
                description="啟用後，編輯食譜時可以請 AI 依食材與步驟估算營養資訊。"
              />
            </form>

            <div className="rounded-panel border border-[var(--line)] bg-[var(--surface)] px-4 py-4 text-sm leading-7 text-[var(--muted)]">
              <p>`gpt-*` 模型需要 OpenAI key。</p>
              <p>`gemini-*` 模型需要 Gemini key。</p>
              <p>API key 只用於你的 AI 營養估算設定。</p>
            </div>
          </div>

          <div className="space-y-4">
            <form action={updateAiSettingsAction} className="space-y-4">
              <label className="block">
                <span className="field-label">AI Model</span>
                <input
                  name="aiModel"
                  defaultValue={user.aiModel ?? ""}
                  placeholder="例如 gpt-4.1-mini 或 gemini-2.5-flash"
                  className="form-control"
                />
              </label>

              <label className="block">
                <span className="field-label">AI API Key</span>
                <input
                  name="aiApiKey"
                  type="password"
                  placeholder={user.aiApiKeyConfigured ? "留空代表沿用目前 key" : "輸入 API key"}
                  className="form-control"
                />
              </label>

              <button type="submit" className="btn-primary">
                儲存 AI 設定
              </button>
            </form>

            {user.aiApiKeyConfigured ? (
              <form action={clearAiApiKeyAction}>
                <button type="submit" className="btn-danger">
                  清除 API key
                </button>
              </form>
            ) : null}
          </div>
        </div>
      </section>

      {user.role === "ADMIN" ? (
        <section className="mt-6 soft-panel rounded-panel p-5 md:p-6">
          <div>
            <p className="eyebrow">Admin</p>
            <h2 className="mt-2 text-2xl font-semibold">成員管理</h2>
            <p className="mt-3 max-w-3xl text-sm leading-7 text-[var(--muted)]">
              管理員可以建立邀請連結，或直接建立需要首次登入改密碼的成員帳號。
            </p>
          </div>

          {message === "invite-created" && invite ? (
            <div className="mt-6 rounded-panel border border-[var(--line)] bg-[var(--surface)] p-4 text-sm text-[var(--text)]">
              <p className="font-semibold">
                {inviteMode === "self-setup" ? "邀請連結已建立" : "邀請已建立"}
              </p>
              <p className="mt-2 text-[var(--muted)]">把以下連結提供給使用者，對方可以自行建立帳號。</p>
              <code className="mt-3 block overflow-x-auto rounded-panel bg-[var(--surface-warm)] px-3 py-3 text-xs leading-6">
                {invite}
              </code>
            </div>
          ) : null}

          {message === "managed-user-created" ? (
            <div className="mt-6 rounded-panel border border-[var(--line)] bg-[var(--surface)] p-4 text-sm text-[var(--text)]">
              <p className="font-semibold">成員帳號已建立</p>
              <div className="mt-3 grid gap-3 rounded-panel bg-[var(--surface-warm)] p-4 sm:grid-cols-2">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--muted)]">帳號</p>
                  <p className="mt-2 font-semibold">{managedUsername}</p>
                </div>
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--muted)]">臨時密碼</p>
                  <code className="mt-2 block text-sm">{managedPassword}</code>
                </div>
              </div>
            </div>
          ) : null}

          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <section className="section-card">
              <p className="eyebrow">Invite Link</p>
              <h3 className="mt-2 text-xl font-semibold">建立邀請連結</h3>

              <form action={createInviteTokenAction} className="mt-5 space-y-4">
                <label className="block">
                  <span className="field-label">建議帳號名稱</span>
                  <input
                    name="suggestedUsername"
                    defaultValue={suggestedUsername}
                    placeholder="例如 my_kitchen"
                    className="form-control"
                  />
                </label>

                <button type="submit" className="btn-primary">
                  建立邀請連結
                </button>
              </form>
            </section>

            <section className="section-card">
              <p className="eyebrow">Managed User</p>
              <h3 className="mt-2 text-xl font-semibold">直接建立成員帳號</h3>

              <form action={createManagedUserAction} className="mt-5 space-y-4">
                <label className="block">
                  <span className="field-label">帳號</span>
                  <input
                    name="managedUsername"
                    defaultValue={managedUsername}
                    placeholder="例如 team_member_01"
                    className="form-control"
                    required
                  />
                </label>

                <label className="block">
                  <span className="field-label">臨時密碼</span>
                  <input
                    name="managedPassword"
                    type="text"
                    placeholder="留空會自動產生"
                    className="form-control"
                  />
                </label>

                <button type="submit" className="btn-primary">
                  建立成員帳號
                </button>
              </form>
            </section>
          </div>

          <section className="mt-6 section-card">
            <div>
              <p className="eyebrow">Members</p>
              <h3 className="mt-2 text-xl font-semibold">成員列表</h3>
            </div>

            <div className="mt-4 space-y-3">
              {members.map((member) => (
                <article
                  key={member.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-panel border border-[var(--line)] bg-white px-4 py-4"
                >
                  <div>
                    <p className="font-semibold text-[var(--text)]">{member.username}</p>
                    <p className="mt-1 text-sm text-[var(--muted)]">
                      {member.role === "ADMIN" ? "管理員" : "一般使用者"} · {member._count.recipes} 道食譜
                      {member.mustChangePassword ? " · 首次登入需修改密碼" : ""}
                    </p>
                  </div>

                  {member.role === "USER" ? (
                    <form action={deleteManagedUserAction}>
                      <input type="hidden" name="targetUserId" value={member.id} />
                      <button type="submit" className="btn-danger">
                        刪除成員
                      </button>
                    </form>
                  ) : (
                    <span className="text-sm text-[var(--muted)]">管理員帳號</span>
                  )}
                </article>
              ))}
            </div>
          </section>

          <section className="mt-6 section-card">
            <div>
              <p className="eyebrow">Recent Invites</p>
              <h3 className="mt-2 text-xl font-semibold">最近邀請</h3>
            </div>

            {inviteTokens.length === 0 ? (
              <div className="mt-4 rounded-panel border border-dashed border-[var(--line)] p-4 text-sm text-[var(--muted)]">
                目前沒有邀請紀錄。
              </div>
            ) : (
              <div className="mt-4 max-h-80 space-y-3 overflow-y-auto pr-1">
                {inviteTokens.map((token) => {
                  const isRevokable = !token.usedAt && token.expiresAt > new Date();

                  return (
                    <article
                      key={token.id}
                      className="flex flex-wrap items-center justify-between gap-4 rounded-panel border border-[var(--line)] bg-white px-4 py-4"
                    >
                      <div className="text-sm text-[var(--muted)]">
                        <p className="font-semibold text-[var(--text)]">{getInviteStatusLabel(token)}</p>
                        <p className="mt-1">
                          建立：
                          {new Intl.DateTimeFormat("zh-TW", {
                            dateStyle: "medium",
                            timeStyle: "short"
                          }).format(token.createdAt)}
                        </p>
                        <p className="mt-1">
                          到期：
                          {new Intl.DateTimeFormat("zh-TW", {
                            dateStyle: "medium",
                            timeStyle: "short"
                          }).format(token.expiresAt)}
                        </p>
                        {token.usedByUser?.username ? (
                          <p className="mt-1">使用者：{token.usedByUser.username}</p>
                        ) : null}
                      </div>

                      {isRevokable ? (
                        <form action={revokeInviteTokenAction}>
                          <input type="hidden" name="inviteId" value={token.id} />
                          <button type="submit" className="btn-danger">
                            撤銷邀請
                          </button>
                        </form>
                      ) : (
                        <span className="text-sm text-[var(--muted)]">不可撤銷</span>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </section>
      ) : null}
    </main>
  );
}
