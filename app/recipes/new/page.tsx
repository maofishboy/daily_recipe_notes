import Link from "next/link";
import { createRecipeAction } from "@/app/recipes/actions";
import { buildIngredientRows, buildStepRows } from "@/app/recipes/recipe-form-data";
import {
  RecipeIngredientsSection,
  RecipeStepsSection
} from "@/app/recipes/recipe-form-sections";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getImageUploadLimitMb, isR2Configured } from "@/lib/r2";

function readParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function NewRecipePage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const query = await searchParams;
  const error = readParam(query.error);
  const r2Enabled = isR2Configured();
  const imageLimitMb = getImageUploadLimitMb();

  const categories = await prisma.category.findMany({
    where: {
      OR: [{ isSystem: true }, { userId: user.id }]
    },
    orderBy: [{ isSystem: "desc" }, { sortOrder: "asc" }, { createdAt: "asc" }]
  });

  const defaultCategoryId =
    categories.find((category) => category.slug === "quick-easy")?.id ?? categories[0]?.id ?? "";

  const ingredientRows = buildIngredientRows([]);
  const stepRows = buildStepRows([]);

  return (
    <main className="page-shell-narrow">
      <section className="soft-panel rounded-panel p-5 md:p-6">
        <div>
          <p className="eyebrow">New Recipe</p>
          <h1 className="mt-2 text-3xl font-semibold">新增食譜</h1>
          <p className="mt-4 text-sm leading-7 text-[var(--muted)]">
            先完成料理名稱、分類、食材與步驟。圖片、營養資訊與細節可以之後再補，避免一開始被太多欄位卡住。
          </p>
        </div>

        {error ? <div className="status-danger mt-5">{error}</div> : null}

        <form id="new-recipe-form" action={createRecipeAction} className="mt-6 space-y-5">
          <section className="section-card">
            <p className="eyebrow">Basics</p>
            <h2 className="mt-2 text-2xl font-semibold">基本資料</h2>

            <div className="mt-5 grid gap-4 md:grid-cols-2">
              <label className="block">
                <span className="field-label">食譜名稱</span>
                <input
                  name="title"
                  placeholder="例如：番茄炒蛋、香煎雞胸"
                  className="form-control"
                  required
                />
              </label>

              <label className="block">
                <span className="field-label">分類</span>
                <select name="categoryId" defaultValue={defaultCategoryId} className="form-control" required>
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
                  defaultValue={1}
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
                  placeholder="分鐘"
                  className="form-control"
                />
              </label>

              <label className="block">
                <span className="field-label">難度</span>
                <select name="difficulty" defaultValue="" className="form-control">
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
                placeholder="例如：適合下班快速完成、便當菜、家常主菜"
                className="form-control"
              />
            </label>
          </section>

          <RecipeIngredientsSection rows={ingredientRows} noteValue="" />
          <RecipeStepsSection rows={stepRows} />

          <details className="section-card" open>
            <summary className="cursor-pointer list-none">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="eyebrow">Cover</p>
                  <h2 className="mt-2 text-2xl font-semibold">封面圖片</h2>
                </div>
                <p className="text-sm text-[var(--muted)]">可選填，也可以使用預設封面。</p>
              </div>
            </summary>

            <p className="mt-4 text-sm text-[var(--muted)]">
              支援 JPG / PNG / WEBP，大小上限 {imageLimitMb} MB。
            </p>

            <label className="mt-4 block">
              <span className="field-label">上傳圖片</span>
              <input
                name="image"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="form-control file:mr-4 file:rounded-full file:border-0 file:bg-[var(--accent-soft)] file:px-4 file:py-2 file:text-sm file:text-[var(--text)]"
              />
            </label>

            <label className="mt-4 flex items-center gap-3 rounded-panel border border-[var(--line)] bg-[var(--surface)] px-4 py-3 text-sm text-[var(--text)]">
              <input name="useDefaultImage" type="checkbox" className="h-4 w-4 accent-[var(--accent)]" />
              <span>沒有圖片時使用預設封面</span>
            </label>

            {!r2Enabled ? (
              <p className="mt-3 text-sm leading-7 text-[var(--muted)]">
                Cloudflare R2 尚未設定，因此目前不能上傳新圖片；仍可使用預設封面。
              </p>
            ) : null}
          </details>

          <details className="section-card">
            <summary className="cursor-pointer list-none">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="eyebrow">Nutrition</p>
                  <h2 className="mt-2 text-2xl font-semibold">營養資訊</h2>
                </div>
                <p className="text-sm text-[var(--muted)]">選填，之後也能編輯。</p>
              </div>
            </summary>

            <div className="mt-5 grid gap-3 md:grid-cols-4">
              <label className="block">
                <span className="field-label">熱量 kcal</span>
                <input name="nutritionCaloriesKcal" inputMode="decimal" placeholder="420" className="form-control" />
              </label>

              <label className="block">
                <span className="field-label">蛋白質 g</span>
                <input name="nutritionProteinG" inputMode="decimal" placeholder="24" className="form-control" />
              </label>

              <label className="block">
                <span className="field-label">脂肪 g</span>
                <input name="nutritionFatG" inputMode="decimal" placeholder="15" className="form-control" />
              </label>

              <label className="block">
                <span className="field-label">碳水 g</span>
                <input name="nutritionCarbsG" inputMode="decimal" placeholder="28" className="form-control" />
              </label>
            </div>
          </details>
        </form>

        <div className="sticky-action-bar mt-6">
          <div className="mx-auto flex max-w-5xl flex-wrap justify-center gap-3">
            <Link href="/recipes" className="btn-secondary">
              返回食譜庫
            </Link>
            <button form="new-recipe-form" type="submit" className="btn-primary">
              建立食譜
            </button>
          </div>
        </div>
      </section>
    </main>
  );
}
