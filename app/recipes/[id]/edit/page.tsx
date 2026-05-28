import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  deleteRecipeAction,
  estimateRecipeNutritionAction,
  saveEstimatedNutritionAction,
  updateRecipeAction
} from "@/app/recipes/actions";
import { buildIngredientRows, buildStepRows } from "@/app/recipes/recipe-form-data";
import {
  RecipeIngredientsSection,
  RecipeStepsSection
} from "@/app/recipes/recipe-form-sections";
import { canUseAiNutrition } from "@/lib/ai";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getImageUploadLimitMb, isR2Configured } from "@/lib/r2";

function readParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function readAiPreview(query: Record<string, string | string[] | undefined>) {
  const caloriesKcal = readParam(query.aiCaloriesKcal);
  const proteinG = readParam(query.aiProteinG);
  const fatG = readParam(query.aiFatG);
  const carbsG = readParam(query.aiCarbsG);
  const model = readParam(query.aiModel);
  const notes = readParam(query.aiNotes);

  if (!caloriesKcal || !proteinG || !fatG || !carbsG || !model) {
    return null;
  }

  return {
    caloriesKcal,
    proteinG,
    fatG,
    carbsG,
    model,
    notes: notes?.trim() || null
  };
}

export default async function EditRecipePage({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const { id } = await params;
  const query = await searchParams;
  const error = readParam(query.error);
  const message = readParam(query.message);
  const aiPreview = readAiPreview(query);
  const aiEnabled = canUseAiNutrition(user);
  const r2Enabled = isR2Configured();
  const imageLimitMb = getImageUploadLimitMb();

  const [recipe, categories] = await Promise.all([
    prisma.recipe.findFirst({
      where: {
        id,
        userId: user.id
      },
      include: {
        ingredients: {
          orderBy: {
            sortOrder: "asc"
          }
        },
        nutrition: true,
        steps: {
          orderBy: {
            sortOrder: "asc"
          }
        }
      }
    }),
    prisma.category.findMany({
      where: {
        OR: [{ isSystem: true }, { userId: user.id }]
      },
      orderBy: [{ isSystem: "desc" }, { sortOrder: "asc" }, { createdAt: "asc" }]
    })
  ]);

  if (!recipe) {
    notFound();
  }

  const ingredientRows = buildIngredientRows(recipe.ingredients);
  const stepRows = buildStepRows(recipe.steps);

  return (
    <main className="page-shell-narrow">
      <section className="soft-panel rounded-panel p-5 md:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="eyebrow">Edit Recipe</p>
            <h1 className="mt-2 text-3xl font-semibold">編輯食譜</h1>
            <p className="mt-4 max-w-3xl text-sm leading-7 text-[var(--muted)]">
              調整料理基本資料、食材、步驟、圖片與營養資訊。既有食材與步驟會完整顯示，避免編輯時不小心漏存。
            </p>
          </div>
          <Link href={`/recipes/${recipe.id}`} className="btn-secondary">
            查看食譜
          </Link>
        </div>

        {message === "ai-estimated" ? (
          <div className="status-success mt-5">AI 已完成營養估算，請確認預覽後再套用。</div>
        ) : null}

        {message === "ai-saved" ? (
          <div className="status-success mt-5">AI 營養估算已儲存到這道食譜。</div>
        ) : null}

        {error ? <div className="status-danger mt-5">{error}</div> : null}

        <form id="edit-recipe-form" action={updateRecipeAction} className="mt-6 space-y-5">
          <input type="hidden" name="recipeId" value={recipe.id} />
          <input type="hidden" name="returnTo" value="edit" />

          <section className="section-card">
            <p className="eyebrow">Basics</p>
            <h2 className="mt-2 text-2xl font-semibold">基本資料</h2>

            <div className="mt-5 grid gap-4 md:grid-cols-2">
              <label className="block">
                <span className="field-label">食譜名稱</span>
                <input name="title" defaultValue={recipe.title} className="form-control" required />
              </label>

              <label className="block">
                <span className="field-label">分類</span>
                <select name="categoryId" defaultValue={recipe.categoryId} className="form-control" required>
                  {categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="mt-4 grid gap-4 md:grid-cols-3">
              <label className="block">
                <span className="field-label">基準份數</span>
                <input
                  name="servingsBase"
                  type="number"
                  min={1}
                  max={20}
                  defaultValue={recipe.servingsBase}
                  className="form-control"
                />
              </label>

              <label className="block">
                <span className="field-label">烹調時間</span>
                <input
                  name="cookTimeMinutes"
                  type="number"
                  min={1}
                  max={1440}
                  defaultValue={recipe.cookTimeMinutes ?? ""}
                  className="form-control"
                />
              </label>

              <label className="block">
                <span className="field-label">難度</span>
                <select name="difficulty" defaultValue={recipe.difficulty?.toString() ?? ""} className="form-control">
                  <option value="">未設定</option>
                  {[1, 2, 3, 4, 5].map((level) => (
                    <option key={level} value={level}>
                      {level} / 5
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="mt-4 block">
              <span className="field-label">料理描述</span>
              <textarea
                name="description"
                rows={3}
                defaultValue={recipe.description ?? ""}
                placeholder="例如：適合下班快速完成、便當菜、家常主菜"
                className="form-control"
              />
            </label>
          </section>

          <RecipeIngredientsSection rows={ingredientRows} noteValue={recipe.note ?? ""} />
          <RecipeStepsSection rows={stepRows} />

          <details className="section-card" open>
            <summary className="cursor-pointer list-none">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="eyebrow">Cover</p>
                  <h2 className="mt-2 text-2xl font-semibold">封面圖片</h2>
                </div>
                <p className="text-sm text-[var(--muted)]">可換圖、移除，或改用預設封面。</p>
              </div>
            </summary>

            <p className="mt-4 text-sm text-[var(--muted)]">
              支援 JPG / PNG / WEBP，大小上限 {imageLimitMb} MB。
            </p>

            {recipe.imageUrl ? (
              <div className="mt-5 overflow-hidden rounded-panel border border-[var(--line)] bg-white">
                <div className="relative h-64 w-full">
                  <Image
                    src={recipe.imageUrl}
                    alt={recipe.title}
                    fill
                    sizes="(min-width: 768px) 60vw, 100vw"
                    className="object-cover"
                  />
                </div>
              </div>
            ) : null}

            <label className="mt-5 block">
              <span className="field-label">上傳新圖片</span>
              <input
                name="image"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="form-control file:mr-4 file:rounded-full file:border-0 file:bg-[var(--accent-soft)] file:px-4 file:py-2 file:text-sm file:text-[var(--text)]"
              />
            </label>

            {recipe.imageUrl ? (
              <label className="mt-4 flex items-center gap-3 text-sm text-[var(--muted)]">
                <input name="removeImage" type="checkbox" className="h-4 w-4" />
                <span>更新時一併移除目前圖片</span>
              </label>
            ) : null}

            <label className="mt-4 flex items-center gap-3 rounded-panel border border-[var(--line)] bg-[var(--surface)] px-4 py-3 text-sm text-[var(--text)]">
              <input name="useDefaultImage" type="checkbox" className="h-4 w-4 accent-[var(--accent)]" />
              <span>改用預設封面圖片</span>
            </label>

            {!r2Enabled ? (
              <p className="mt-3 text-sm leading-7 text-[var(--muted)]">
                Cloudflare R2 尚未設定，因此目前無法上傳新圖片；仍可使用預設封面。
              </p>
            ) : null}
          </details>

          <section className="section-card">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="eyebrow">Nutrition</p>
                <h2 className="mt-2 text-2xl font-semibold">營養資訊</h2>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <p className="text-sm text-[var(--muted)]">
                  {recipe.nutrition?.source === "AI" ? "目前來源：AI 估算" : "目前來源：手動填寫"}
                </p>
                <button
                  type="submit"
                  formAction={estimateRecipeNutritionAction}
                  disabled={!aiEnabled}
                  className={`btn-secondary ${
                    aiEnabled ? "" : "cursor-not-allowed opacity-60"
                  }`}
                >
                  AI 估算
                </button>
              </div>
            </div>

            <p className="mt-3 text-sm leading-7 text-[var(--muted)]">
              可手動填寫；若帳號已啟用 AI，也能先估算再決定是否套用。
            </p>

            <div className="mt-5 grid gap-3 md:grid-cols-4">
              <label className="block">
                <span className="field-label">熱量 kcal</span>
                <input
                  name="nutritionCaloriesKcal"
                  inputMode="decimal"
                  defaultValue={recipe.nutrition?.caloriesKcal?.toString() ?? ""}
                  className="form-control"
                />
              </label>

              <label className="block">
                <span className="field-label">蛋白質 g</span>
                <input
                  name="nutritionProteinG"
                  inputMode="decimal"
                  defaultValue={recipe.nutrition?.proteinG?.toString() ?? ""}
                  className="form-control"
                />
              </label>

              <label className="block">
                <span className="field-label">脂肪 g</span>
                <input
                  name="nutritionFatG"
                  inputMode="decimal"
                  defaultValue={recipe.nutrition?.fatG?.toString() ?? ""}
                  className="form-control"
                />
              </label>

              <label className="block">
                <span className="field-label">碳水 g</span>
                <input
                  name="nutritionCarbsG"
                  inputMode="decimal"
                  defaultValue={recipe.nutrition?.carbsG?.toString() ?? ""}
                  className="form-control"
                />
              </label>
            </div>

            {!aiEnabled ? (
              <p className="mt-4 text-sm leading-7 text-[var(--muted)]">
                若要使用 AI 營養估算，請先到帳號設定啟用 AI 並設定 API Key。
              </p>
            ) : null}

            {aiPreview ? (
              <div className="mt-5 rounded-panel border border-[var(--line)] bg-[var(--surface)] p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="eyebrow">AI Preview</p>
                    <h3 className="mt-2 text-lg font-semibold">AI 估算預覽</h3>
                  </div>
                  <p className="text-sm text-[var(--muted)]">{aiPreview.model}</p>
                </div>

                <div className="mt-4 grid gap-3 md:grid-cols-4">
                  <article className="card-small p-4">
                    <p className="text-sm text-[var(--muted)]">熱量</p>
                    <p className="mt-2 text-lg font-semibold">{aiPreview.caloriesKcal} kcal</p>
                  </article>
                  <article className="card-small p-4">
                    <p className="text-sm text-[var(--muted)]">蛋白質</p>
                    <p className="mt-2 text-lg font-semibold">{aiPreview.proteinG} g</p>
                  </article>
                  <article className="card-small p-4">
                    <p className="text-sm text-[var(--muted)]">脂肪</p>
                    <p className="mt-2 text-lg font-semibold">{aiPreview.fatG} g</p>
                  </article>
                  <article className="card-small p-4">
                    <p className="text-sm text-[var(--muted)]">碳水</p>
                    <p className="mt-2 text-lg font-semibold">{aiPreview.carbsG} g</p>
                  </article>
                </div>

                {aiPreview.notes ? (
                  <details className="mt-4 rounded-panel border border-[var(--line)] bg-[var(--surface-warm)] px-4 py-4">
                    <summary className="cursor-pointer text-sm font-semibold text-[var(--text)]">
                      查看 AI 估算備註
                    </summary>
                    <p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-[var(--muted)]">
                      {aiPreview.notes}
                    </p>
                  </details>
                ) : null}

                <div className="mt-4 flex flex-wrap gap-3">
                  <input type="hidden" name="aiModel" value={aiPreview.model} />
                  <input type="hidden" name="aiCaloriesKcal" value={aiPreview.caloriesKcal} />
                  <input type="hidden" name="aiProteinG" value={aiPreview.proteinG} />
                  <input type="hidden" name="aiFatG" value={aiPreview.fatG} />
                  <input type="hidden" name="aiCarbsG" value={aiPreview.carbsG} />
                  <button type="submit" formAction={saveEstimatedNutritionAction} className="btn-primary">
                    套用 AI 估算
                  </button>

                  <Link href={`/recipes/${recipe.id}/edit`} className="btn-secondary">
                    取消預覽
                  </Link>
                </div>
              </div>
            ) : null}
          </section>
        </form>

        <div className="sticky-action-bar mt-6">
          <div className="mx-auto flex max-w-5xl flex-wrap justify-center gap-3">
            <Link href={`/recipes/${recipe.id}`} className="btn-secondary">
              返回食譜
            </Link>
            <button form="edit-recipe-form" type="submit" className="btn-primary">
              儲存變更
            </button>
            <form action={deleteRecipeAction}>
              <input type="hidden" name="recipeId" value={recipe.id} />
              <input type="hidden" name="returnTo" value="edit" />
              <button type="submit" className="btn-danger">
                刪除食譜
              </button>
            </form>
          </div>
        </div>
      </section>
    </main>
  );
}
