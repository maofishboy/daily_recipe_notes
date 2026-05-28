# Daily Recipe Notes

Daily Recipe Notes 是一個手機優先的個人食譜管理工具，用來快速整理食譜、食材、採買清單、調味料與烹具，並支援做菜時使用的 Cooking Mode。

## 功能

- 食譜列表、分類、搜尋與瀏覽
- 食譜新增、編輯、刪除與圖片封面
- 食材、步驟、份量、難度、時間與營養資訊
- Cooking Mode，適合做菜時逐步閱讀
- 採買清單，可依食譜加入與勾選食材
- 調味料與烹具管理
- 帳號登入、邀請註冊與基本使用者設定
- 可選的 AI 營養估算，每位使用者可在帳號頁設定自己的 API key

## 技術

- Next.js App Router
- TypeScript
- Tailwind CSS
- Prisma
- PostgreSQL
- Cookie session 登入
- Cloudflare R2 圖片儲存
- Playwright E2E 測試
- Cloud Run / Docker 部署

## 本機開發

安裝套件：

```bash
npm install
```

建立本機環境檔：

```bash
cp .env.example .env
```

啟動資料庫與開發環境後，執行 Prisma：

```bash
npx prisma generate
npx prisma migrate deploy
npm run prisma:seed
```

啟動開發伺服器：

```bash
npm run dev
```

## 環境變數

請不要提交真實 `.env`、Neon、Cloudflare R2、GCP 或 AI API key。

此 repo 只保留範本：

- `.env.example`
- `.env.production.example`
- `.env.cloudrun.yaml.example`

正式部署時請在本機或雲端環境中填入真實值。

## 常用指令

```bash
npm run lint
npm run build
npm run test:e2e
npm run validate:production-env -- .env.production
```

## 部署備註

目前專案可部署到 Google Cloud Run，資料庫使用 Neon PostgreSQL，圖片使用 Cloudflare R2。正式金鑰與連線字串應只存在本機環境檔或雲端環境變數，不應進入 GitHub。

## GitHub 安全規則

此公開版本已排除：

- 真實 `.env` 與 production env 檔
- Neon / Cloudflare / GCP / AI key
- 私有 todo、系統規格、驗收流程、AI development、instruction 範本
- 本機開發紀錄與部署過程筆記
- UI/UX skill 參考資料夾
