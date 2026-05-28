import Image from "next/image";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const PAGE_SIZE = 12;

function readParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function normalizePage(value: string | undefined) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 1;
}

function buildRecipesHref(params: { q?: string; category?: string; page?: number }) {
  const searchParams = new URLSearchParams();

  if (params.q) {
    searchParams.set("q", params.q);
  }

  if (params.category && params.category !== "all") {
    searchParams.set("category", params.category);
  }

  if (params.page && params.page > 1) {
    searchParams.set("page", String(params.page));
  }

  const queryString = searchParams.toString();
  return queryString ? `/recipes?${queryString}` : "/recipes";
}

function createPagination(currentPage: number, totalPages: number) {
  const pages = new Set<number>([1, totalPages, currentPage, currentPage - 1, currentPage + 1]);
  return Array.from(pages)
    .filter((page) => page >= 1 && page <= totalPages)
    .sort((a, b) => a - b);
}

function formatCookTime(minutes: number | null) {
  return minutes ? `${minutes} 分鐘` : "未設定時間";
}

function getMessageText(message: string | undefined) {
  switch (message) {
    case "login-success":
      return "登入成功，已回到你的食譜庫。";
    case "password-updated":
      return "密碼已更新，可以繼續使用食譜系統。";
    case "deleted":
      return "食譜已刪除。";
    default:
      return null;
  }
}

export default async function RecipesPage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const query = await searchParams;
  const message = readParam(query.message);
  const error = readParam(query.error);
  const keyword = readParam(query.q)?.trim() ?? "";
  const activeCategory = readParam(query.category)?.trim() ?? "all";
  const requestedPage = normalizePage(readParam(query.page));

  const recipeWhere = {
    userId: user.id,
    ...(activeCategory !== "all"
      ? {
          category: {
            slug: activeCategory
          }
        }
      : {}),
    ...(keyword
      ? {
          OR: [
            {
              title: {
                contains: keyword,
                mode: "insensitive" as const
              }
            },
            {
              description: {
                contains: keyword,
                mode: "insensitive" as const
              }
            },
            {
              note: {
                contains: keyword,
                mode: "insensitive" as const
              }
            },
            {
              ingredients: {
                some: {
                  name: {
                    contains: keyword,
                    mode: "insensitive" as const
                  }
                }
              }
            }
          ]
        }
      : {})
  };

  const [categories, totalCount] = await Promise.all([
    prisma.category.findMany({
      where: {
        OR: [{ isSystem: true }, { userId: user.id }]
      },
      orderBy: [{ isSystem: "desc" }, { sortOrder: "asc" }, { createdAt: "asc" }],
      select: {
        id: true,
        name: true,
        slug: true
      }
    }),
    prisma.recipe.count({
      where: recipeWhere
    })
  ]);

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const currentPage = Math.min(requestedPage, totalPages);

  const recipes = await prisma.recipe.findMany({
    where: recipeWhere,
    orderBy: {
      updatedAt: "desc"
    },
    skip: (currentPage - 1) * PAGE_SIZE,
    take: PAGE_SIZE,
    include: {
      category: {
        select: {
          name: true
        }
      },
      ingredients: {
        select: {
          id: true
        }
      },
      steps: {
        select: {
          id: true
        }
      }
    }
  });

  const pagination = createPagination(currentPage, totalPages);
  const messageText = getMessageText(message);

  return (
    <main className="page-shell">
      <section className="soft-panel rounded-panel p-5 md:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="eyebrow">Recipe Library</p>
            <h1 className="mt-2 text-3xl font-semibold">食譜庫</h1>
            <p className="mt-3 max-w-3xl text-sm leading-7 text-[var(--muted)]">
              用名稱、食材或分類快速找到想做的料理。列表保留圖片、分類、份數、食材數與步驟數，方便先掃描再進入詳細頁。
            </p>
          </div>
          <Link href="/recipes/new" className="btn-primary">
            新增食譜
          </Link>
        </div>

        {messageText ? <div className="status-success mt-5">{messageText}</div> : null}
        {error === "not-found" ? (
          <div className="status-danger mt-5">找不到這道食譜，可能已經被刪除或沒有權限查看。</div>
        ) : null}

        <form action="/recipes" className="mt-6 grid gap-3 lg:grid-cols-[1fr_auto]">
          <label className="block">
            <span className="field-label">搜尋食譜或食材</span>
            <input
              name="q"
              defaultValue={keyword}
              placeholder="例如：雞胸、湯、早餐"
              className="form-control"
            />
          </label>

          <div className="flex items-end">
            {activeCategory !== "all" ? (
              <input type="hidden" name="category" value={activeCategory} />
            ) : null}
            <button type="submit" className="btn-primary w-full lg:w-auto">
              搜尋
            </button>
          </div>
        </form>

        <div className="no-scrollbar mt-5 flex gap-2 overflow-x-auto pb-1">
          <Link
            href={buildRecipesHref({ q: keyword, category: "all" })}
            className={activeCategory === "all" ? "chip chip-active" : "chip"}
          >
            全部
          </Link>

          {categories.map((category) => (
            <Link
              key={category.id}
              href={buildRecipesHref({ q: keyword, category: category.slug ?? "all" })}
              className={activeCategory === category.slug ? "chip chip-active" : "chip"}
            >
              {category.name}
            </Link>
          ))}
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm text-[var(--muted)]">
          <span>
            共 {totalCount} 道食譜
            {totalPages > 1 ? `，第 ${currentPage} / ${totalPages} 頁` : ""}
          </span>
          {keyword ? <span>搜尋：{keyword}</span> : null}
        </div>
      </section>

      <section className="mt-6">
        {recipes.length === 0 ? (
          <div className="soft-panel rounded-panel border-dashed p-6 text-sm leading-7 text-[var(--muted)]">
            沒有符合條件的食譜。可以換一個關鍵字、切回全部分類，或直接新增一道常做料理。
            <div className="mt-4">
              <Link href="/recipes/new" className="btn-primary">
                新增第一道食譜
              </Link>
            </div>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {recipes.map((recipe) => (
              <article
                key={recipe.id}
                className="overflow-hidden rounded-panel border border-[var(--line)] bg-[var(--surface)] shadow-paper transition hover:-translate-y-0.5 hover:border-[var(--accent)]"
              >
                <Link href={`/recipes/${recipe.id}`} className="block">
                  <div className="relative h-44 border-b border-[var(--line)] bg-[var(--surface-warm)]">
                    <Image
                      src={recipe.imageUrl || "/logo.png"}
                      alt={recipe.title}
                      fill
                      sizes="(min-width: 1280px) 30vw, (min-width: 768px) 45vw, 100vw"
                      className="object-cover transition duration-300 hover:scale-[1.02]"
                    />
                  </div>
                </Link>

                <div className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[var(--accent)]">{recipe.category.name}</p>
                      <Link
                        href={`/recipes/${recipe.id}`}
                        className="mt-1 block line-clamp-2 text-xl font-semibold hover:text-[var(--accent)]"
                      >
                        {recipe.title}
                      </Link>
                    </div>
                    <span className="shrink-0 rounded-full border border-[var(--line)] px-3 py-1 text-xs font-semibold text-[var(--muted)]">
                      {recipe.servingsBase} 份
                    </span>
                  </div>

                  <p className="mt-3 line-clamp-2 min-h-[3.5rem] text-sm leading-7 text-[var(--muted)]">
                    {recipe.description || recipe.note || "尚未新增描述，可以從詳細頁查看食材與步驟。"}
                  </p>

                  <div className="mt-4 flex flex-wrap gap-2 text-xs text-[var(--muted)]">
                    <span className="chip min-h-0 px-3 py-1">{recipe.ingredients.length} 食材</span>
                    <span className="chip min-h-0 px-3 py-1">{recipe.steps.length} 步驟</span>
                    <span className="chip min-h-0 px-3 py-1">{formatCookTime(recipe.cookTimeMinutes)}</span>
                  </div>

                  <div className="mt-5 grid grid-cols-2 gap-3">
                    <Link href={`/recipes/${recipe.id}/edit`} className="btn-secondary">
                      編輯
                    </Link>
                    <Link href={`/recipes/${recipe.id}/cook`} className="btn-cook">
                      開始做菜
                    </Link>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}

        {totalPages > 1 ? (
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link
              href={buildRecipesHref({
                q: keyword,
                category: activeCategory,
                page: Math.max(1, currentPage - 1)
              })}
              className={currentPage === 1 ? "btn-secondary pointer-events-none opacity-50" : "btn-secondary"}
            >
              上一頁
            </Link>

            {pagination.map((page) => (
              <Link
                key={page}
                href={buildRecipesHref({ q: keyword, category: activeCategory, page })}
                className={page === currentPage ? "chip chip-active" : "chip"}
              >
                {page}
              </Link>
            ))}

            <Link
              href={buildRecipesHref({
                q: keyword,
                category: activeCategory,
                page: Math.min(totalPages, currentPage + 1)
              })}
              className={
                currentPage === totalPages ? "btn-secondary pointer-events-none opacity-50" : "btn-secondary"
              }
            >
              下一頁
            </Link>
          </div>
        ) : null}
      </section>
    </main>
  );
}
