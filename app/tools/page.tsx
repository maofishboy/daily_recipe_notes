import Image from "next/image";
import Link from "next/link";
import { PantryItemType } from "@prisma/client";
import {
  createPantryItemAction,
  deletePantryItemAction,
  updatePantryItemAction
} from "@/app/tools/actions";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getImageUploadLimitMb, isR2Configured } from "@/lib/r2";

type TypeQuery = "seasoning" | "tool";

function readParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function getActiveType(value: string | undefined): TypeQuery {
  return value === "tool" ? "tool" : "seasoning";
}

function getEnumType(type: TypeQuery) {
  return type === "tool" ? PantryItemType.TOOL : PantryItemType.SEASONING;
}

function buildToolsHref(type: TypeQuery, extra?: Record<string, string>) {
  const searchParams = new URLSearchParams({ type });

  Object.entries(extra ?? {}).forEach(([key, value]) => {
    if (value) {
      searchParams.set(key, value);
    }
  });

  return `/tools?${searchParams.toString()}`;
}

function getTypeLabel(type: TypeQuery) {
  return type === "tool" ? "烹具" : "調味料";
}

function mapToolsErrorMessage(error: string | undefined) {
  switch (error) {
    case "name-required":
      return "請輸入名稱。";
    case "invalid-link":
      return "連結格式不正確，請使用 http 或 https 開頭。";
    case "not-found":
      return "找不到這個項目，可能已經被刪除。";
    case "image-type-invalid":
      return "圖片格式只支援 JPG、PNG、WEBP。";
    case "image-too-large":
      return "圖片太大，請改用較小的檔案。";
    case "r2-not-configured":
      return "Cloudflare R2 尚未設定，目前無法上傳圖片。";
    case "image-upload-failed":
      return "圖片上傳失敗，請稍後再試。";
    default:
      return null;
  }
}

function getPanelMode(mode: string | undefined) {
  if (mode === "new") {
    return "new";
  }

  return "view";
}

function getMessageText(message: string | undefined) {
  switch (message) {
    case "created":
      return "項目已新增。";
    case "updated":
      return "項目已更新。";
    case "deleted":
      return "項目已刪除。";
    default:
      return null;
  }
}

export default async function ToolsPage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const params = await searchParams;
  const activeType = getActiveType(readParam(params.type));
  const activeEnumType = getEnumType(activeType);
  const message = readParam(params.message);
  const error = readParam(params.error);
  const selectedId = readParam(params.item);
  const editId = readParam(params.edit);
  const mode = getPanelMode(readParam(params.mode));
  const r2Enabled = isR2Configured();
  const imageLimitMb = getImageUploadLimitMb();

  const [seasoningCount, toolCount, items, recipes] = await Promise.all([
    prisma.pantryItem.count({
      where: {
        userId: user.id,
        type: PantryItemType.SEASONING
      }
    }),
    prisma.pantryItem.count({
      where: {
        userId: user.id,
        type: PantryItemType.TOOL
      }
    }),
    prisma.pantryItem.findMany({
      where: {
        userId: user.id,
        type: activeEnumType
      },
      orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }],
      include: {
        recipeRefs: {
          orderBy: {
            sortOrder: "asc"
          },
          include: {
            recipe: {
              select: {
                id: true,
                title: true
              }
            }
          }
        }
      }
    }),
    prisma.recipe.findMany({
      where: {
        userId: user.id
      },
      orderBy: {
        updatedAt: "desc"
      },
      select: {
        id: true,
        title: true
      }
    })
  ]);

  const currentSelectedId = editId || selectedId || null;
  const selectedItem = currentSelectedId ? items.find((item) => item.id === currentSelectedId) ?? null : null;
  const editingItem = editId ? items.find((item) => item.id === editId) ?? null : null;
  const linkedRecipeIds = new Set(editingItem?.recipeRefs.map((ref) => ref.recipe.id) ?? []);
  const formAction = editingItem ? updatePantryItemAction : createPantryItemAction;
  const errorMessage = mapToolsErrorMessage(error);
  const successMessage = getMessageText(message);
  const showDetailPanel = mode === "new" || Boolean(editingItem) || Boolean(selectedItem);

  return (
    <main className="page-shell">
      <section className="soft-panel rounded-panel p-5 md:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="eyebrow">Kitchen Tools</p>
            <h1 className="mt-2 text-3xl font-semibold">調味料與烹具</h1>
            <p className="mt-4 max-w-3xl text-sm leading-7 text-[var(--muted)]">
              把常用調味料與烹具整理在這裡，之後可以連結到食譜，做菜前更容易確認需要準備什麼。
            </p>
          </div>
        </div>

        {successMessage ? <div className="status-success mt-5">{successMessage}</div> : null}
        {errorMessage ? <div className="status-danger mt-5">{errorMessage}</div> : null}

        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <article className="card-small p-4">
            <p className="text-sm text-[var(--muted)]">調味料</p>
            <h2 className="mt-2 text-2xl font-semibold">{seasoningCount}</h2>
          </article>

          <article className="card-small p-4">
            <p className="text-sm text-[var(--muted)]">烹具</p>
            <h2 className="mt-2 text-2xl font-semibold">{toolCount}</h2>
          </article>
        </div>
      </section>

      <section className={`mt-6 grid gap-6 ${showDetailPanel ? "lg:grid-cols-[0.82fr_1.18fr]" : ""}`}>
        <aside className="soft-panel rounded-panel p-5 md:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              <Link
                href={buildToolsHref("seasoning")}
                className={activeType === "seasoning" ? "chip chip-active" : "chip"}
              >
                調味料
              </Link>
              <Link href={buildToolsHref("tool")} className={activeType === "tool" ? "chip chip-active" : "chip"}>
                烹具
              </Link>
            </div>

            <Link href={buildToolsHref(activeType, { mode: "new" })} className="btn-primary">
              新增{getTypeLabel(activeType)}
            </Link>
          </div>

          <div className="mt-6 flex items-center justify-between gap-3">
            <div>
              <p className="eyebrow">List</p>
              <h2 className="mt-2 text-2xl font-semibold">{getTypeLabel(activeType)}列表</h2>
            </div>
            <span className="text-sm text-[var(--muted)]">{items.length} 項</span>
          </div>

          {items.length === 0 ? (
            <div className="mt-5 rounded-panel border border-dashed border-[var(--line)] p-5 text-sm leading-7 text-[var(--muted)]">
              還沒有{getTypeLabel(activeType)}。點「新增{getTypeLabel(activeType)}」後再填寫名稱、用途與圖片。
            </div>
          ) : (
            <div className="mt-5 max-h-[42rem] space-y-3 overflow-y-auto pr-1">
              {items.map((item) => {
                const isActive = currentSelectedId === item.id && !editId;
                const isEditing = editId === item.id;

                return (
                  <article
                    key={item.id}
                    className={`rounded-panel border p-4 transition ${
                      isActive || isEditing
                        ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                        : "border-[var(--line)] bg-[var(--surface)]"
                    }`}
                  >
                    <Link href={buildToolsHref(activeType, { item: item.id })} className="block">
                      <div className="flex gap-4">
                        <div className="w-20 shrink-0 overflow-hidden rounded-panel border border-[var(--line)] bg-white">
                          {item.imageUrl ? (
                            <div className="relative h-20 w-full">
                              <Image src={item.imageUrl} alt={item.name} fill sizes="80px" className="object-cover" />
                            </div>
                          ) : (
                            <div className="flex h-20 items-center justify-center bg-[var(--surface-warm)] text-xs text-[var(--muted)]">
                              無圖片
                            </div>
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <p className="text-base font-semibold text-[var(--text)]">{item.name}</p>
                          {item.brand ? <p className="mt-1 text-sm text-[var(--muted)]">{item.brand}</p> : null}
                          <p className="mt-2 line-clamp-2 text-sm text-[var(--muted)]">
                            {item.description || item.usage || "尚未新增描述或使用方式。"}
                          </p>
                          {item.recipeRefs.length > 0 ? (
                            <p className="mt-2 text-xs text-[var(--muted)]">連結 {item.recipeRefs.length} 道食譜</p>
                          ) : null}
                        </div>
                      </div>
                    </Link>
                  </article>
                );
              })}
            </div>
          )}
        </aside>

        {showDetailPanel ? (
          <section className="soft-panel rounded-panel p-5 md:p-6">
            {mode === "new" || editingItem ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="eyebrow">Editor</p>
                    <h2 className="mt-2 text-2xl font-semibold">
                      {editingItem ? `編輯${getTypeLabel(activeType)}` : `新增${getTypeLabel(activeType)}`}
                    </h2>
                  </div>

                  {editingItem || items.length > 0 ? (
                    <Link
                      href={buildToolsHref(activeType, selectedItem ? { item: selectedItem.id } : undefined)}
                      className="btn-secondary"
                    >
                      關閉表單
                    </Link>
                  ) : null}
                </div>

                <form action={formAction} className="mt-6 space-y-4">
                  <input type="hidden" name="type" value={activeType} />
                  {editingItem ? <input type="hidden" name="itemId" value={editingItem.id} /> : null}

                  <label className="block">
                    <span className="field-label">名稱</span>
                    <input
                      name="name"
                      defaultValue={editingItem?.name ?? ""}
                      placeholder={activeType === "tool" ? "例如：平底鍋" : "例如：醬油"}
                      className="form-control"
                      required
                    />
                  </label>

                  <label className="block">
                    <span className="field-label">品牌</span>
                    <input name="brand" defaultValue={editingItem?.brand ?? ""} placeholder="可選填" className="form-control" />
                  </label>

                  <section className="rounded-panel border border-[var(--line)] bg-[var(--surface)] p-4">
                    <p className="font-semibold text-[var(--text)]">圖片</p>
                    <p className="mt-1 text-sm text-[var(--muted)]">
                      支援 JPG / PNG / WEBP，大小上限 {imageLimitMb} MB。
                    </p>

                    {editingItem?.imageUrl ? (
                      <div className="mt-4 overflow-hidden rounded-panel border border-[var(--line)]">
                        <div className="relative h-48 w-full">
                          <Image
                            src={editingItem.imageUrl}
                            alt={editingItem.name}
                            fill
                            sizes="(min-width: 1024px) 36vw, 100vw"
                            className="object-cover"
                          />
                        </div>
                      </div>
                    ) : null}

                    <label className="mt-4 block">
                      <span className="field-label">上傳圖片</span>
                      <input
                        name="image"
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="form-control file:mr-4 file:rounded-full file:border-0 file:bg-[var(--accent-soft)] file:px-4 file:py-2 file:text-sm file:text-[var(--text)]"
                      />
                    </label>

                    {editingItem?.imageUrl ? (
                      <label className="mt-4 flex items-center gap-3 text-sm text-[var(--muted)]">
                        <input name="removeImage" type="checkbox" className="h-4 w-4" />
                        <span>更新時一併移除目前圖片</span>
                      </label>
                    ) : null}

                    {!r2Enabled ? (
                      <p className="mt-3 text-sm leading-7 text-[var(--muted)]">
                        Cloudflare R2 尚未設定，因此目前無法上傳新圖片。
                      </p>
                    ) : null}
                  </section>

                  <label className="block">
                    <span className="field-label">描述</span>
                    <textarea
                      name="description"
                      rows={3}
                      defaultValue={editingItem?.description ?? ""}
                      placeholder="記錄特色、用途、適合搭配的料理"
                      className="form-control"
                    />
                  </label>

                  <label className="block">
                    <span className="field-label">使用方式</span>
                    <textarea
                      name="usage"
                      rows={3}
                      defaultValue={editingItem?.usage ?? ""}
                      placeholder="例如：煎魚前先預熱、湯品最後再加"
                      className="form-control"
                    />
                  </label>

                  <label className="block">
                    <span className="field-label">參考連結</span>
                    <input
                      name="linkUrl"
                      type="url"
                      defaultValue={editingItem?.linkUrl ?? ""}
                      placeholder="https://example.com"
                      className="form-control"
                    />
                  </label>

                  <label className="block">
                    <span className="field-label">備註</span>
                    <textarea
                      name="note"
                      rows={4}
                      defaultValue={editingItem?.note ?? ""}
                      placeholder="購買地點、保存方式、替代品"
                      className="form-control"
                    />
                  </label>

                  <section className="rounded-panel border border-[var(--line)] bg-[var(--surface)] p-4">
                    <p className="eyebrow">Recipe Links</p>
                    <h3 className="mt-2 text-lg font-semibold">連結食譜</h3>

                    {recipes.length === 0 ? (
                      <p className="mt-4 text-sm leading-7 text-[var(--muted)]">
                        目前沒有食譜可以連結。
                      </p>
                    ) : (
                      <div className="mt-4 max-h-64 space-y-2 overflow-y-auto pr-1">
                        {recipes.map((recipe) => (
                          <label
                            key={recipe.id}
                            className="flex items-center gap-3 rounded-panel border border-[var(--line)] bg-white px-4 py-3 text-sm text-[var(--text)]"
                          >
                            <input
                              name="linkedRecipeId"
                              type="checkbox"
                              value={recipe.id}
                              defaultChecked={linkedRecipeIds.has(recipe.id)}
                              className="h-4 w-4 accent-[var(--accent)]"
                            />
                            <span>{recipe.title}</span>
                          </label>
                        ))}
                      </div>
                    )}
                  </section>

                  <div className="flex flex-wrap gap-3">
                    <button type="submit" className="btn-primary">
                      {editingItem ? "儲存變更" : `新增${getTypeLabel(activeType)}`}
                    </button>

                    <Link
                      href={buildToolsHref(activeType, selectedItem ? { item: selectedItem.id } : undefined)}
                      className="btn-secondary"
                    >
                      取消
                    </Link>
                  </div>
                </form>
              </>
            ) : selectedItem ? (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="eyebrow">Detail</p>
                    <h2 className="mt-2 text-2xl font-semibold">{selectedItem.name}</h2>
                    <p className="mt-2 text-sm text-[var(--muted)]">
                      {selectedItem.brand || "未設定品牌"} · {getTypeLabel(activeType)}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-3">
                    <Link href={buildToolsHref(activeType, { edit: selectedItem.id })} className="btn-secondary">
                      編輯
                    </Link>

                    <form action={deletePantryItemAction}>
                      <input type="hidden" name="itemId" value={selectedItem.id} />
                      <input type="hidden" name="type" value={activeType} />
                      <button type="submit" className="btn-danger">
                        刪除
                      </button>
                    </form>
                  </div>
                </div>

                <div className="mt-6 grid gap-6 xl:grid-cols-[0.72fr_1.28fr]">
                  <div className="overflow-hidden rounded-panel border border-[var(--line)] bg-white">
                    {selectedItem.imageUrl ? (
                      <div className="relative aspect-[4/3] w-full">
                        <Image
                          src={selectedItem.imageUrl}
                          alt={selectedItem.name}
                          fill
                          sizes="(min-width: 1280px) 24vw, 100vw"
                          className="object-cover"
                        />
                      </div>
                    ) : (
                      <div className="flex aspect-[4/3] items-center justify-center bg-[var(--surface-warm)] text-sm text-[var(--muted)]">
                        尚未上傳圖片
                      </div>
                    )}
                  </div>

                  <div className="space-y-4">
                    {selectedItem.description ? (
                      <article className="section-card shadow-none">
                        <p className="font-semibold text-[var(--text)]">描述</p>
                        <p className="mt-2 text-sm leading-7 text-[var(--muted)]">{selectedItem.description}</p>
                      </article>
                    ) : null}

                    {selectedItem.usage ? (
                      <article className="section-card shadow-none">
                        <p className="font-semibold text-[var(--text)]">使用方式</p>
                        <p className="mt-2 text-sm leading-7 text-[var(--muted)]">{selectedItem.usage}</p>
                      </article>
                    ) : null}

                    {selectedItem.note ? (
                      <article className="section-card shadow-none">
                        <p className="font-semibold text-[var(--text)]">備註</p>
                        <p className="mt-2 text-sm leading-7 text-[var(--muted)]">{selectedItem.note}</p>
                      </article>
                    ) : null}

                    {selectedItem.recipeRefs.length > 0 ? (
                      <article className="section-card shadow-none">
                        <p className="font-semibold text-[var(--text)]">相關食譜</p>
                        <div className="mt-3 flex flex-wrap gap-2">
                          {selectedItem.recipeRefs.map((ref) => (
                            <Link key={ref.id} href={`/recipes/${ref.recipe.id}`} className="chip">
                              {ref.recipe.title}
                            </Link>
                          ))}
                        </div>
                      </article>
                    ) : (
                      <article className="rounded-panel border border-dashed border-[var(--line)] bg-[var(--surface)] p-4 text-sm text-[var(--muted)]">
                        尚未連結食譜。
                      </article>
                    )}

                    {selectedItem.linkUrl ? (
                      <a
                        href={selectedItem.linkUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-block text-sm font-semibold text-[var(--accent)]"
                      >
                        開啟參考連結
                      </a>
                    ) : null}
                  </div>
                </div>
              </>
            ) : (
              <div className="rounded-panel border border-dashed border-[var(--line)] p-5 text-sm leading-7 text-[var(--muted)]">
                從左側選擇一個項目查看細節，或點新增開始建立{getTypeLabel(activeType)}。
              </div>
            )}
          </section>
        ) : null}
      </section>
    </main>
  );
}
