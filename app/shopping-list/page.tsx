import Link from "next/link";
import {
  clearCheckedItemsAction,
  clearShoppingListAction,
  toggleShoppingListItemAction,
  updateShoppingListSourcesAction
} from "@/app/shopping-list/actions";
import { SubmitCheckbox } from "@/app/ui/submit-checkbox";
import { ensureShoppingList, requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

function readParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function formatItemAmount(quantity: { toString(): string } | null, unit: string | null) {
  return [quantity?.toString(), unit].filter(Boolean).join(" ") || "適量";
}

function getMessageText(message: string | undefined) {
  switch (message) {
    case "recipe-added":
      return "食譜已加入採買清單。";
    case "sources-updated":
      return "採買來源已更新，食材清單也已重新整理。";
    case "checked-cleared":
      return "已清除勾選完成的項目。";
    case "list-cleared":
      return "採買清單已清空。";
    default:
      return null;
  }
}

export default async function ShoppingListPage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const query = await searchParams;
  const message = readParam(query.message);

  await ensureShoppingList(user.id);

  const [shoppingList, recipes] = await Promise.all([
    prisma.shoppingList.findUniqueOrThrow({
      where: {
        userId: user.id
      },
      include: {
        recipes: {
          orderBy: {
            updatedAt: "desc"
          },
          include: {
            recipe: {
              select: {
                id: true,
                title: true,
                category: {
                  select: {
                    name: true
                  }
                }
              }
            }
          }
        },
        items: {
          orderBy: [{ checked: "asc" }, { name: "asc" }, { createdAt: "asc" }]
        }
      }
    }),
    prisma.recipe.findMany({
      where: {
        userId: user.id
      },
      orderBy: [{ category: { sortOrder: "asc" } }, { updatedAt: "desc" }],
      select: {
        id: true,
        title: true,
        servingsBase: true,
        category: {
          select: {
            name: true
          }
        },
        ingredients: {
          select: {
            id: true
          }
        }
      }
    })
  ]);

  const recipeSelectionMap = new Map(
    shoppingList.recipes.map((source) => [source.recipeId, source.servings])
  );
  const checkedItems = shoppingList.items.filter((item) => item.checked);
  const activeItems = shoppingList.items.filter((item) => !item.checked);
  const messageText = getMessageText(message);

  const groupedRecipes = recipes.reduce<Record<string, typeof recipes>>((groups, recipe) => {
    const categoryName = recipe.category.name;

    if (!groups[categoryName]) {
      groups[categoryName] = [];
    }

    groups[categoryName].push(recipe);
    return groups;
  }, {});

  return (
    <main className="page-shell">
      <section className="soft-panel rounded-panel p-5 md:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="eyebrow">Shopping List</p>
            <h1 className="mt-2 text-3xl font-semibold">採買清單</h1>
            <p className="mt-4 max-w-3xl text-sm leading-7 text-[var(--muted)]">
              買菜時優先看待買項目；在家規劃時再展開食譜來源，調整要採買的料理與份數。
            </p>
          </div>

          <Link href="/recipes" className="btn-secondary">
            回食譜庫
          </Link>
        </div>

        {messageText ? <div className="status-success mt-5">{messageText}</div> : null}

        <div className="mt-6 grid gap-4 md:grid-cols-3">
          <article className="card-small p-4">
            <p className="text-sm text-[var(--muted)]">清單名稱</p>
            <h2 className="mt-2 text-xl font-semibold">{shoppingList.name}</h2>
          </article>

          <article className="card-small p-4">
            <p className="text-sm text-[var(--muted)]">待買項目</p>
            <h2 className="mt-2 text-xl font-semibold">{activeItems.length}</h2>
          </article>

          <article className="card-small p-4">
            <p className="text-sm text-[var(--muted)]">已勾選</p>
            <h2 className="mt-2 text-xl font-semibold">{checkedItems.length}</h2>
          </article>
        </div>
      </section>

      <section className="mt-6 grid gap-6 lg:grid-cols-[1.08fr_0.92fr]">
        <section className="soft-panel rounded-panel p-5 md:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="eyebrow">Items</p>
              <h2 className="mt-2 text-2xl font-semibold">待買食材</h2>
            </div>

            <div className="flex flex-wrap gap-3">
              <form action={clearCheckedItemsAction}>
                <button type="submit" className="btn-secondary">
                  清除已買
                </button>
              </form>

              <form action={clearShoppingListAction}>
                <button type="submit" className="btn-danger">
                  清空清單
                </button>
              </form>
            </div>
          </div>

          {shoppingList.items.length === 0 ? (
            <div className="mt-5 rounded-panel border border-dashed border-[var(--line)] p-5 text-sm leading-7 text-[var(--muted)]">
              目前沒有採買項目。先從食譜詳細頁加入採買，或在右側選擇要採買的食譜來源。
            </div>
          ) : (
            <>
              <div className="mt-5 max-h-[38rem] space-y-3 overflow-y-auto pr-1">
                {activeItems.length === 0 ? (
                  <div className="rounded-panel border border-dashed border-[var(--line)] p-5 text-sm leading-7 text-[var(--muted)]">
                    所有項目都已勾選。可以清除已買項目，或重新調整食譜來源。
                  </div>
                ) : (
                  activeItems.map((item) => (
                    <article key={item.id} className="rounded-panel border border-[var(--line)] bg-[var(--surface)] px-4 py-4">
                      <div className="flex items-start gap-4">
                        <form action={toggleShoppingListItemAction} className="pt-1">
                          <input type="hidden" name="itemId" value={item.id} />
                          <SubmitCheckbox checked={false} compact />
                        </form>

                        <div className="min-w-0 flex-1">
                          <h3 className="text-base font-semibold text-[var(--text)]">{item.name}</h3>
                          <p className="mt-2 text-sm text-[var(--muted)]">
                            {formatItemAmount(item.quantity, item.unit)}
                          </p>
                        </div>
                      </div>
                    </article>
                  ))
                )}
              </div>

              {checkedItems.length > 0 ? (
                <details className="mt-6 rounded-panel border border-[var(--line)] bg-[var(--surface)] p-4">
                  <summary className="cursor-pointer list-none text-sm font-semibold text-[var(--text)]">
                    查看已買項目（{checkedItems.length}）
                  </summary>
                  <div className="mt-4 max-h-72 space-y-3 overflow-y-auto pr-1">
                    {checkedItems.map((item) => (
                      <article key={item.id} className="rounded-panel border border-[var(--line)] bg-[var(--surface-warm)] px-4 py-4">
                        <div className="flex items-start gap-4">
                          <form action={toggleShoppingListItemAction} className="pt-1">
                            <input type="hidden" name="itemId" value={item.id} />
                            <SubmitCheckbox checked compact />
                          </form>

                          <div className="min-w-0 flex-1">
                            <h3 className="text-base font-medium text-[var(--muted)] line-through">
                              {item.name}
                            </h3>
                            <p className="mt-2 text-sm text-[var(--muted)]">
                              {formatItemAmount(item.quantity, item.unit)}
                            </p>
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                </details>
              ) : null}
            </>
          )}
        </section>

        <aside className="soft-panel rounded-panel p-5 md:p-6 lg:sticky lg:top-32 lg:self-start">
          <div>
            <p className="eyebrow">Sources</p>
            <h2 className="mt-2 text-2xl font-semibold">採買來源</h2>
            <p className="mt-3 text-sm leading-7 text-[var(--muted)]">
              選擇要採買的食譜並調整份數，系統會依食材合併清單。
            </p>
          </div>

          {recipes.length === 0 ? (
            <div className="mt-5 rounded-panel border border-dashed border-[var(--line)] p-5 text-sm leading-7 text-[var(--muted)]">
              還沒有食譜可以加入採買。先建立食譜後再回來整理清單。
            </div>
          ) : (
            <form action={updateShoppingListSourcesAction} className="mt-5 space-y-5">
              <div className="max-h-[34rem] space-y-5 overflow-y-auto pr-1">
                {Object.entries(groupedRecipes).map(([categoryName, categoryRecipes]) => (
                  <section key={categoryName} className="rounded-panel border border-[var(--line)] bg-[var(--surface)] p-4">
                    <p className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--muted)]">
                      {categoryName}
                    </p>
                    <div className="mt-3 space-y-3">
                      {categoryRecipes.map((recipe) => {
                        const selectedServings =
                          recipeSelectionMap.get(recipe.id) ?? recipe.servingsBase;

                        return (
                          <label
                            key={recipe.id}
                            className="grid gap-3 rounded-panel border border-[var(--line)] bg-white p-4 md:grid-cols-[auto_1fr_96px]"
                          >
                            <input type="hidden" name="sourceRecipeId" value={recipe.id} />
                            <input
                              name="selectedRecipeId"
                              type="checkbox"
                              value={recipe.id}
                              defaultChecked={recipeSelectionMap.has(recipe.id)}
                              className="mt-1 h-5 w-5 accent-[var(--accent)]"
                            />

                            <div>
                              <p className="font-semibold text-[var(--text)]">{recipe.title}</p>
                              <p className="mt-2 text-sm text-[var(--muted)]">
                                基準 {recipe.servingsBase} 份 · {recipe.ingredients.length} 食材
                              </p>
                            </div>

                            <label>
                              <span className="field-label">份數</span>
                              <input
                                name="sourceServings"
                                type="number"
                                min={1}
                                max={20}
                                defaultValue={selectedServings}
                                className="form-control"
                              />
                            </label>
                          </label>
                        );
                      })}
                    </div>
                  </section>
                ))}
              </div>

              <button type="submit" className="btn-primary w-full">
                更新採買清單
              </button>
            </form>
          )}
        </aside>
      </section>
    </main>
  );
}
