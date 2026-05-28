"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { logoutAction } from "@/app/account/actions";

type SiteNavigationProps = {
  currentUser: {
    username: string;
    role: string;
  } | null;
};

const authenticatedNavItems = [
  { href: "/", label: "今日" },
  { href: "/recipes", label: "食譜庫" },
  { href: "/shopping-list", label: "採買" },
  { href: "/tools", label: "廚房工具" },
  { href: "/account", label: "帳號" }
];

const publicNavItems = [
  { href: "/", label: "首頁" },
  { href: "/login", label: "登入" }
];

function isActive(pathname: string, href: string) {
  if (href === "/") {
    return pathname === "/";
  }

  return pathname === href || pathname.startsWith(`${href}/`);
}

function getUserInitials(username: string) {
  const trimmed = username.trim();
  return trimmed.slice(0, 2).toUpperCase() || "DR";
}

export default function SiteNavigation({ currentUser }: SiteNavigationProps) {
  const pathname = usePathname();
  const navItems = currentUser ? authenticatedNavItems : publicNavItems;

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--line)] bg-[rgba(248,243,234,0.96)] backdrop-blur-xl">
      <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-3 md:px-6">
        <Link href="/" className="min-w-0">
          <p className="font-title text-lg font-semibold leading-tight text-[var(--text)] md:text-xl">
            Daily Recipe Notes
          </p>
          <p className="hidden text-xs text-[var(--muted)] sm:block">
            找食譜、買菜、做菜都集中在同一個地方
          </p>
        </Link>

        {currentUser ? (
          <details className="group relative shrink-0">
            <summary className="flex cursor-pointer list-none items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--surface)] px-2.5 py-2 text-sm text-[var(--text)] transition hover:border-[var(--accent)]">
              <div className="hidden text-right md:block">
                <p className="text-xs text-[var(--muted)]">目前帳號</p>
                <p className="mt-0.5 font-semibold">{currentUser.username}</p>
              </div>
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--accent-soft)] text-sm font-bold text-[var(--accent-strong)]">
                {getUserInitials(currentUser.username)}
              </span>
            </summary>

            <div className="absolute right-0 mt-3 w-56 rounded-panel border border-[var(--line)] bg-[var(--surface)] p-2 shadow-paper">
              <div className="border-b border-[var(--line)] px-3 py-3">
                <p className="text-xs text-[var(--muted)]">目前帳號</p>
                <p className="mt-1 font-semibold text-[var(--text)]">{currentUser.username}</p>
              </div>

              <div className="p-1">
                <Link href="/account" className="menu-link">
                  帳號設定
                </Link>
                <form action={logoutAction}>
                  <button type="submit" className="menu-link w-full text-left">
                    登出
                  </button>
                </form>
              </div>
            </div>
          </details>
        ) : (
          <Link href="/login" className="btn-secondary shrink-0">
            登入
          </Link>
        )}
      </div>

      <nav className="no-scrollbar mx-auto flex w-full max-w-6xl gap-2 overflow-x-auto px-4 pb-3 md:px-6">
        {navItems.map((item) => {
          const active = isActive(pathname, item.href);

          return (
            <Link
              key={item.href}
              href={item.href}
              className={active ? "bookmark-tab bookmark-tab-active" : "bookmark-tab"}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
