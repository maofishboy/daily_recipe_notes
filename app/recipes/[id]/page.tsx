import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { addRecipeToShoppingListAction } from "@/app/shopping-list/actions";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

function formatScaledQuantity(value: number) {
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2).replace(/\.?0+$/, "");
}

function formatNutritionValue(value: { toString(): string } | null | undefined, suffix: string) {
  if (!value) {
    return `未設定 ${suffix}`;
  }

  const raw = value.toString();
  const numeric = Number(raw);

  if (!Number.isFinite(numeric)) {
    return `${raw} ${suffix}`;
  }

  return `${formatScaledQuantity(numeric)} ${suffix}`;
}

function getIngredientAmount(quantity: { toString(): string } | null, unit: string | null) {
  if (!quantity) {
    return unit || "適量";
  }

  const numericValue = Number(quantity.toString());

  if (!Number.isFinite(numericValue)) {
    return [quantity.toString(), unit].filter(Boolean).join(" ");
  }

  return [formatScaledQuantity(numericValue), unit].filter(Boolean).join(" ");
}

function getCookTimeLabel(cookTimeMinutes: number | null) {
  return cookTimeMinutes ? `${cookTimeMinutes} 分鐘` : "未設定";
}

function getDifficultyLabel(difficulty: number | null) {
  return difficulty ? `${difficulty} / 5` : "未設定";
}

function readParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function RecipeDetailPage({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const { id } = await params;
  const query = await searchParams;
  const message = readParam(query.message);
  const error = readParam(query.error);

  const recipe = await prisma.recipe.findFirst({
    where: {
      id,
      userId: user.id
    },
    include: {
      category: {
        select: {
          name: true
        }
      },
      ingredients: {
        orderBy: {
          sortOrder: "asc"
        }
      },
      steps: {
        orderBy: {
          sortOrder: "asc"
        }
      },
      pantryRefs: {
        orderBy: {
          sortOrder: "asc"
        },
        select: {
          id: true,
          pantryItem: {
            select: {
              id: true,
              name: true,
              type: true
            }
          }
        }
      },
      nutrition: true
    }
  });

  if (!recipe) {
    notFound();
  }

  const linkedSeasonings = recipe.pantryRefs.filter((ref) => ref.pantryItem.type === "SEASONING");
  const linkedTools = recipe.pantryRefs.filter((ref) => ref.pantryItem.type === "TOOL");

  return (
    <main className="page-shell">
      <section className="soft-panel rounded-panel overflow-hidden">
        <div className="grid lg:grid-cols-[0.92fr_1.08fr]">
          <div className="relative min-h-[260px] border-b border-[var(--line)] bg-[var(--surface-warm)] lg:border-b-0 lg:border-r">
            <Image
              src={recipe.imageUrl || "/logo.png"}
              alt={recipe.title}
              fill
              sizes="(min-width: 1024px) 48vw, 100vw"
              className="object-cover"
            />
          </div>

          <div className="p-5 md:p-7">
            <p className="eyebrow">Recipe</p>
            <h1 className="mt-2 font-title text-3xl font-semibold leading-tight md:text-4xl">
              {recipe.title}
            </h1>
            <p className="mt-3 text-sm font-semibold text-[var(--accent)]">{recipe.category.name}</p>

            <div className="mt-6 grid gap-3 sm:grid-cols-3">
              <article className="card-small p-4">
                <p className="text-sm text-[var(--muted)]">份數</p>
                <p className="mt-2 text-lg font-semibold">{recipe.servingsBase} 份</p>
              </article>
              <article className="card-small p-4">
                <p className="text-sm text-[var(--muted)]">時間</p>
                <p className="mt-2 text-lg font-semibold">{getCookTimeLabel(recipe.cookTimeMinutes)}</p>
              </article>
              <article className="card-small p-4">
                <p className="text-sm text-[var(--muted)]">難度</p>
                <p className="mt-2 text-lg font-semibold">{getDifficultyLabel(recipe.difficulty)}</p>
              </article>
            </div>

            <div className="mt-6 rounded-panel border border-[var(--line)] bg-[var(--surface)] p-4">
              <p className="text-sm font-semibold text-[var(--muted)]">料理描述</p>
              <p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-[var(--text)]">
                {recipe.description || "尚未新增描述。"}
              </p>
              {recipe.note ? (
                <p className="mt-4 whitespace-pre-wrap border-t border-[var(--line)] pt-4 text-sm leading-7 text-[var(--muted)]">
                  {recipe.note}
                </p>
              ) : null}
            </div>

            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              <Link href={`/recipes/${recipe.id}/cook?servings=${recipe.servingsBase}`} className="btn-cook">
                開始 Cooking Mode
              </Link>
              <form action={addRecipeToShoppingListAction}>
                <input type="hidden" name="recipeId" value={recipe.id} />
                <input type="hidden" name="servings" value={recipe.servingsBase} />
                <button type="submit" className="btn-secondary w-full">
                  加入採買清單
                </button>
              </form>
            </div>
          </div>
        </div>
      </section>

      {message === "created" ? <div className="status-success mt-5">食譜已建立，可以開始補充細節或直接做菜。</div> : null}
      {message === "updated" ? <div className="status-success mt-5">食譜已更新。</div> : null}
      {error ? <div className="status-danger mt-5">{error}</div> : null}

      <section className="mt-6 grid gap-4 xl:grid-cols-[0.95fr_1.05fr]">
        <article className="section-card">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="eyebrow">Ingredients</p>
              <h2 className="mt-2 text-2xl font-semibold">食材</h2>
            </div>
            <p className="text-sm text-[var(--muted)]">{recipe.ingredients.length} 項</p>
          </div>

          {recipe.ingredients.length === 0 ? (
            <p className="mt-4 text-sm text-[var(--muted)]">尚未新增食材。</p>
          ) : (
            <ul className="mt-4 space-y-3">
              {recipe.ingredients.map((ingredient) => (
                <li key={ingredient.id} className="rounded-panel border border-[var(--line)] bg-[var(--surface)] px-4 py-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold">{ingredient.name}</span>
                    <span className="text-sm text-[var(--muted)]">
                      {getIngredientAmount(ingredient.quantity, ingredient.unit)}
                    </span>
                  </div>
                  {ingredient.note ? (
                    <p className="mt-2 text-sm leading-7 text-[var(--muted)]">{ingredient.note}</p>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </article>

        <article className="section-card">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="eyebrow">Steps</p>
              <h2 className="mt-2 text-2xl font-semibold">步驟</h2>
            </div>
            <p className="text-sm text-[var(--muted)]">{recipe.steps.length} 步</p>
          </div>

          {recipe.steps.length === 0 ? (
            <p className="mt-4 text-sm text-[var(--muted)]">尚未新增步驟。</p>
          ) : (
            <ol className="mt-4 space-y-3">
              {recipe.steps.map((step, index) => (
                <li key={step.id} className="rounded-panel border border-[var(--line)] bg-[var(--surface)] px-4 py-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold">步驟 {index + 1}</span>
                    <span className="text-sm text-[var(--muted)]">
                      {step.timerMinutes ? `${step.timerMinutes} 分鐘` : "不計時"}
                    </span>
                  </div>
                  <p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-[var(--text)]">
                    {step.description}
                  </p>
                  {step.note ? (
                    <p className="mt-2 text-sm leading-7 text-[var(--muted)]">{step.note}</p>
                  ) : null}
                </li>
              ))}
            </ol>
          )}
        </article>
      </section>

      <section className="mt-6 section-card">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="eyebrow">Nutrition</p>
            <h2 className="mt-2 text-2xl font-semibold">營養資訊</h2>
          </div>
          <Link href={`/recipes/${recipe.id}/edit`} className="btn-secondary">
            編輯營養
          </Link>
        </div>

        {recipe.nutrition ? (
          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <article className="card-small p-4">
              <p className="text-sm text-[var(--muted)]">熱量</p>
              <p className="mt-2 text-xl font-semibold">
                {formatNutritionValue(recipe.nutrition.caloriesKcal, "kcal")}
              </p>
            </article>
            <article className="card-small p-4">
              <p className="text-sm text-[var(--muted)]">蛋白質</p>
              <p className="mt-2 text-xl font-semibold">
                {formatNutritionValue(recipe.nutrition.proteinG, "g")}
              </p>
            </article>
            <article className="card-small p-4">
              <p className="text-sm text-[var(--muted)]">脂肪</p>
              <p className="mt-2 text-xl font-semibold">
                {formatNutritionValue(recipe.nutrition.fatG, "g")}
              </p>
            </article>
            <article className="card-small p-4">
              <p className="text-sm text-[var(--muted)]">碳水</p>
              <p className="mt-2 text-xl font-semibold">
                {formatNutritionValue(recipe.nutrition.carbsG, "g")}
              </p>
            </article>
          </div>
        ) : (
          <p className="mt-4 text-sm leading-7 text-[var(--muted)]">
            尚未填寫營養資訊。可以到編輯頁手動填寫，或在帳號啟用 AI 後估算。
          </p>
        )}
      </section>

      {recipe.pantryRefs.length > 0 ? (
        <section className="mt-6 grid gap-4 md:grid-cols-2">
          <article className="section-card">
            <p className="eyebrow">Seasonings</p>
            <h2 className="mt-2 text-xl font-semibold">相關調味料</h2>
            {linkedSeasonings.length === 0 ? (
              <p className="mt-4 text-sm text-[var(--muted)]">沒有連結調味料。</p>
            ) : (
              <div className="mt-4 flex flex-wrap gap-2">
                {linkedSeasonings.map((ref) => (
                  <Link
                    key={ref.id}
                    href={`/tools?type=seasoning&item=${ref.pantryItem.id}`}
                    className="chip"
                  >
                    {ref.pantryItem.name}
                  </Link>
                ))}
              </div>
            )}
          </article>

          <article className="section-card">
            <p className="eyebrow">Tools</p>
            <h2 className="mt-2 text-xl font-semibold">相關烹具</h2>
            {linkedTools.length === 0 ? (
              <p className="mt-4 text-sm text-[var(--muted)]">沒有連結烹具。</p>
            ) : (
              <div className="mt-4 flex flex-wrap gap-2">
                {linkedTools.map((ref) => (
                  <Link key={ref.id} href={`/tools?type=tool&item=${ref.pantryItem.id}`} className="chip">
                    {ref.pantryItem.name}
                  </Link>
                ))}
              </div>
            )}
          </article>
        </section>
      ) : null}

      <div className="sticky-action-bar mt-6">
        <div className="mx-auto flex max-w-6xl flex-wrap justify-center gap-3">
          <Link href="/recipes" className="btn-secondary">
            返回食譜庫
          </Link>
          <Link href={`/recipes/${recipe.id}/edit`} className="btn-secondary">
            編輯
          </Link>
          <Link href={`/recipes/${recipe.id}/cook?servings=${recipe.servingsBase}`} className="btn-cook">
            開始做菜
          </Link>
        </div>
      </div>
    </main>
  );
}
