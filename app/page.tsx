import Image from "next/image";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const quickLinks = [
  {
    title: "新增食譜",
    description: "先填名稱、分類、食材與步驟，圖片和營養資訊可以之後補。",
    href: "/recipes/new",
    cta: "建立食譜"
  },
  {
    title: "整理採買",
    description: "把多道食譜的食材合併成一份買菜清單。",
    href: "/shopping-list",
    cta: "查看採買"
  },
  {
    title: "管理廚房工具",
    description: "記錄常用調味料與烹具，之後可連到食譜。",
    href: "/tools",
    cta: "打開工具"
  }
];

function getWeekStart(date: Date) {
  const result = new Date(date);
  const day = result.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  result.setHours(0, 0, 0, 0);
  result.setDate(result.getDate() + diff);
  return result;
}

function formatCookTime(minutes: number | null) {
  return minutes ? `${minutes} 分鐘` : "未設定";
}

export default async function HomePage() {
  const currentUser = await getCurrentUser();
  const weekStart = getWeekStart(new Date());

  let recipeCount = 0;
  let toolCount = 0;
  let weeklyAdded = 0;
  let recentRecipes: Array<{
    id: string;
    title: string;
    imageUrl: string | null;
    cookTimeMinutes: number | null;
    difficulty: number | null;
    category: {
      name: string;
    };
  }> = [];

  if (currentUser) {
    [recipeCount, toolCount, weeklyAdded, recentRecipes] = await Promise.all([
      prisma.recipe.count({
        where: {
          userId: currentUser.id
        }
      }),
      prisma.pantryItem.count({
        where: {
          userId: currentUser.id
        }
      }),
      prisma.recipe.count({
        where: {
          userId: currentUser.id,
          createdAt: {
            gte: weekStart
          }
        }
      }),
      prisma.recipe.findMany({
        where: {
          userId: currentUser.id
        },
        orderBy: {
          updatedAt: "desc"
        },
        take: 4,
        select: {
          id: true,
          title: true,
          imageUrl: true,
          cookTimeMinutes: true,
          difficulty: true,
          category: {
            select: {
              name: true
            }
          }
        }
      })
    ]);
  }

  const summaryCards = [
    { label: "食譜總數", value: recipeCount },
    { label: "廚房工具", value: toolCount },
    { label: "本週新增", value: weeklyAdded }
  ];

  return (
    <main className="page-shell">
      <section className="grid gap-5 lg:grid-cols-[1.02fr_0.98fr] lg:items-stretch">
        <div className="soft-panel rounded-panel p-5 md:p-6">
          <p className="eyebrow">Today</p>
          <h1 className="mt-2 font-title text-3xl font-semibold leading-tight text-[var(--text)] md:text-4xl">
            今天要找食譜、做菜，還是先整理採買？
          </h1>
          <p className="mt-4 max-w-2xl text-sm leading-7 text-[var(--muted)] md:text-base">
            Daily Recipe Notes 會把食譜、步驟、食材與採買清單放在同一個工作流裡。先從最常用的任務開始，不需要在頁面之間猜下一步。
          </p>

          <div className="mt-6 flex flex-wrap gap-3">
            <Link href={currentUser ? "/recipes/new" : "/login"} className="btn-primary">
              新增食譜
            </Link>
            <Link href={currentUser ? "/recipes" : "/login"} className="btn-secondary">
              打開食譜庫
            </Link>
          </div>

          {currentUser ? (
            <div className="mt-6 grid gap-3 sm:grid-cols-3">
              {summaryCards.map((card) => (
                <article key={card.label} className="card-small p-4">
                  <p className="text-sm text-[var(--muted)]">{card.label}</p>
                  <p className="mt-2 text-2xl font-semibold text-[var(--text)]">{card.value}</p>
                </article>
              ))}
            </div>
          ) : (
            <div className="status-warning mt-6">
              這是一個私人食譜系統。請先登入，才能查看自己的食譜、採買清單與廚房工具。
            </div>
          )}
        </div>

        <div className="relative min-h-[260px] overflow-hidden rounded-panel border border-[var(--line)] bg-[var(--surface)]">
          <Image
            src="/logo.png"
            alt="Daily Recipe Notes"
            fill
            priority
            sizes="(min-width: 1024px) 42vw, 100vw"
            className="object-cover"
          />
        </div>
      </section>

      {currentUser ? (
        <section className="mt-6 soft-panel rounded-panel p-5 md:p-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="eyebrow">Recent Recipes</p>
              <h2 className="mt-2 text-2xl font-semibold">最近更新的食譜</h2>
            </div>
            <Link href="/recipes" className="btn-secondary">
              查看全部
            </Link>
          </div>

          {recentRecipes.length > 0 ? (
            <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
              {recentRecipes.map((recipe) => (
                <article key={recipe.id} className="overflow-hidden rounded-panel border border-[var(--line)] bg-[var(--surface)]">
                  <Link href={`/recipes/${recipe.id}`} className="block">
                    <div className="relative h-36 border-b border-[var(--line)] bg-[var(--surface-warm)]">
                      <Image
                        src={recipe.imageUrl || "/logo.png"}
                        alt={recipe.title}
                        fill
                        sizes="(min-width: 1280px) 18vw, (min-width: 768px) 44vw, 100vw"
                        className="object-cover"
                      />
                    </div>
                    <div className="p-4">
                      <p className="text-xs font-semibold text-[var(--accent)]">{recipe.category.name}</p>
                      <h3 className="mt-2 line-clamp-2 text-lg font-semibold text-[var(--text)]">
                        {recipe.title}
                      </h3>
                      <p className="mt-2 text-sm text-[var(--muted)]">
                        {formatCookTime(recipe.cookTimeMinutes)} · 難度 {recipe.difficulty ?? "未設定"}
                      </p>
                    </div>
                  </Link>
                </article>
              ))}
            </div>
          ) : (
            <div className="status-warning mt-5">
              目前還沒有食譜。先建立一道常做的料理，之後採買與 Cooking Mode 才能串起來。
            </div>
          )}
        </section>
      ) : null}

      <section className="mt-6 grid gap-4 md:grid-cols-3">
        {quickLinks.map((item) => (
          <article key={item.title} className="section-card">
            <h2 className="text-lg font-semibold text-[var(--text)]">{item.title}</h2>
            <p className="mt-3 text-sm leading-7 text-[var(--muted)]">{item.description}</p>
            <Link href={currentUser ? item.href : "/login"} className="btn-secondary mt-4">
              {item.cta}
            </Link>
          </article>
        ))}
      </section>
    </main>
  );
}
