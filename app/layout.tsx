import type { Metadata } from "next";
import SiteNavigation from "@/app/site-navigation";
import { getCurrentUser } from "@/lib/auth";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Daily Recipe Notes",
    template: "%s | Daily Recipe Notes"
  },
  description: "個人食譜管理工具，整合食譜、採買清單、Cooking Mode 與廚房工具。"
};

export default async function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  const currentUser = await getCurrentUser();

  return (
    <html lang="zh-TW">
      <body>
        <SiteNavigation
          currentUser={
            currentUser
              ? {
                  username: currentUser.username,
                  role: currentUser.role
                }
              : null
          }
        />
        {children}
      </body>
    </html>
  );
}
