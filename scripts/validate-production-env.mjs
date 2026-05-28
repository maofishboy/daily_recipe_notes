import fs from "node:fs";
import path from "node:path";

const DEFAULT_ENV_PATH = ".env.production";
const PLACEHOLDER_VALUES = new Set([
  "",
  "change-me",
  "replace-with-a-long-random-secret",
  "replace-with-a-strong-initial-password",
  "recipes.example.com",
  "https://recipes.example.com",
  "postgresql://<user>:<password>@<pooled-host>/<database>?sslmode=require",
  "postgresql://<user>:<password>@<direct-host>/<database>?sslmode=require",
  "https://<account-id>.r2.cloudflarestorage.com",
  "https://<public-r2-domain-or-custom-domain>"
]);

function parseEnvFile(content) {
  const values = new Map();

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();

    if (!line || line.startsWith("#")) {
      continue;
    }

    const equalsIndex = line.indexOf("=");
    const colonIndex = line.indexOf(":");
    const separatorCandidates = [equalsIndex, colonIndex].filter((index) => index >= 0);
    const separatorIndex = Math.min(...separatorCandidates);

    if (separatorIndex === -1) {
      continue;
    }

    const key = line.slice(0, separatorIndex).trim();
    const rawValue = line.slice(separatorIndex + 1).trim();
    const value = rawValue.replace(/^['"]|['"]$/g, "");
    values.set(key, value);
  }

  return values;
}

function readValue(env, key) {
  return env.get(key)?.trim() ?? "";
}

function isConfigured(value) {
  return value.length > 0 && !PLACEHOLDER_VALUES.has(value);
}

function isValidUrl(value, protocols) {
  try {
    const url = new URL(value);
    return protocols ? protocols.includes(url.protocol) : true;
  } catch {
    return false;
  }
}

function isPostgresUrl(value) {
  return isValidUrl(value, ["postgresql:", "postgres:"]);
}

function hasSslModeRequire(value) {
  try {
    return new URL(value).searchParams.get("sslmode") === "require";
  } catch {
    return false;
  }
}

function validateR2(values, errors) {
  const configuredKeys = Object.entries(values)
    .filter(([, value]) => value.length > 0)
    .map(([key]) => key);

  if (configuredKeys.length > 0 && configuredKeys.length < Object.keys(values).length) {
    errors.push("R2 相關設定只填了一部分，若要啟用圖片上傳，請把 `R2_*` 欄位全部補齊。");
    return;
  }

  if (configuredKeys.length === Object.keys(values).length) {
    if (!isConfigured(values.endpoint) || !isValidUrl(values.endpoint, ["https:"])) {
      errors.push("`R2_ENDPOINT` 必須是有效的 https 網址。");
    }

    if (!isConfigured(values.publicBaseUrl) || !isValidUrl(values.publicBaseUrl, ["https:"])) {
      errors.push("`R2_PUBLIC_BASE_URL` 必須是有效的 https 網址。");
    }
  }
}

function validateProductionEnv(env) {
  const errors = [];
  const warnings = [];

  const appUrl = readValue(env, "NEXT_PUBLIC_APP_URL");
  const databaseUrl = readValue(env, "DATABASE_URL");
  const directUrl = readValue(env, "DIRECT_URL");
  const authSecret = readValue(env, "AUTH_SECRET");
  const adminUser = readValue(env, "ADMIN_USER");
  const adminPassword = readValue(env, "ADMIN_PASSWORD");
  const inviteTtl = readValue(env, "INVITE_TOKEN_TTL_HOURS");
  const legacyAppDomain = readValue(env, "APP_DOMAIN");
  const legacyPostgresValues = ["POSTGRES_DB", "POSTGRES_USER", "POSTGRES_PASSWORD"].filter((key) =>
    readValue(env, key)
  );
  const r2Values = {
    accountId: readValue(env, "R2_ACCOUNT_ID"),
    accessKeyId: readValue(env, "R2_ACCESS_KEY_ID"),
    secretAccessKey: readValue(env, "R2_SECRET_ACCESS_KEY"),
    bucketName: readValue(env, "R2_BUCKET_NAME"),
    endpoint: readValue(env, "R2_ENDPOINT"),
    publicBaseUrl: readValue(env, "R2_PUBLIC_BASE_URL")
  };
  const aiEnabled = readValue(env, "AI_NUTRITION_ENABLED").toLowerCase() === "true";
  const aiApiKey = readValue(env, "AI_API_KEY");
  const aiModel = readValue(env, "AI_MODEL");

  if (!isConfigured(appUrl)) {
    errors.push("`NEXT_PUBLIC_APP_URL` 尚未設定正式網址。");
  } else if (!isValidUrl(appUrl, ["https:"])) {
    errors.push("`NEXT_PUBLIC_APP_URL` 必須是有效的 https 網址。");
  }

  if (!isConfigured(databaseUrl)) {
    errors.push("`DATABASE_URL` 尚未設定 Neon pooled connection string。");
  } else if (!isPostgresUrl(databaseUrl)) {
    errors.push("`DATABASE_URL` 必須是有效的 PostgreSQL connection string。");
  } else if (!hasSslModeRequire(databaseUrl)) {
    warnings.push("`DATABASE_URL` 建議包含 `sslmode=require`。");
  }

  if (!isConfigured(directUrl)) {
    errors.push("`DIRECT_URL` 尚未設定 Neon direct connection string，migration 會需要它。");
  } else if (!isPostgresUrl(directUrl)) {
    errors.push("`DIRECT_URL` 必須是有效的 PostgreSQL connection string。");
  } else if (!hasSslModeRequire(directUrl)) {
    warnings.push("`DIRECT_URL` 建議包含 `sslmode=require`。");
  }

  if (!isConfigured(authSecret)) {
    errors.push("`AUTH_SECRET` 尚未設定。");
  } else if (authSecret.length < 32) {
    warnings.push("`AUTH_SECRET` 長度偏短，建議至少 32 字元。");
  }

  if (!isConfigured(adminUser)) {
    warnings.push("`ADMIN_USER` 目前未設定，第一次 seed 時可能不方便。");
  }

  if (!isConfigured(adminPassword)) {
    errors.push("`ADMIN_PASSWORD` 尚未設定正式密碼。");
  } else if (adminPassword.length < 8) {
    warnings.push("`ADMIN_PASSWORD` 長度偏短，建議至少 8 字元。");
  }

  if (!inviteTtl) {
    warnings.push("`INVITE_TOKEN_TTL_HOURS` 未設定，將使用預設值。");
  } else {
    const inviteTtlNumber = Number(inviteTtl);

    if (!Number.isInteger(inviteTtlNumber) || inviteTtlNumber < 1) {
      errors.push("`INVITE_TOKEN_TTL_HOURS` 必須是大於 0 的整數。");
    }
  }

  validateR2(r2Values, errors);

  if (aiEnabled && !isConfigured(aiApiKey)) {
    warnings.push(
      "`AI_NUTRITION_ENABLED=true` 但未設定 `AI_API_KEY`。若 production 採每位使用者自行輸入 key，這裡可以維持空值。"
    );
  }

  if (aiEnabled && !aiModel) {
    warnings.push("`AI_NUTRITION_ENABLED=true` 但未設定 `AI_MODEL`，系統會使用預設模型。");
  }

  if (legacyAppDomain) {
    warnings.push("`APP_DOMAIN` 是舊 VM/Caddy 流程變數，Cloud Run production 不需要。");
  }

  if (legacyPostgresValues.length > 0) {
    warnings.push("`POSTGRES_*` 是舊 PostgreSQL container 流程變數，Cloud Run + Neon 應使用 `DATABASE_URL`。");
  }

  return { errors, warnings };
}

function main() {
  const targetPath = process.argv[2] ?? DEFAULT_ENV_PATH;
  const absolutePath = path.resolve(process.cwd(), targetPath);

  if (!fs.existsSync(absolutePath)) {
    console.error(`找不到環境檔：${absolutePath}`);
    process.exit(1);
  }

  const env = parseEnvFile(fs.readFileSync(absolutePath, "utf8"));
  const result = validateProductionEnv(env);

  console.log(`檢查檔案：${absolutePath}`);

  if (result.errors.length === 0 && result.warnings.length === 0) {
    console.log("Cloud Run production 環境變數檢查通過。");
    process.exit(0);
  }

  if (result.errors.length > 0) {
    console.log("\n錯誤：");
    for (const error of result.errors) {
      console.log(`- ${error}`);
    }
  }

  if (result.warnings.length > 0) {
    console.log("\n提醒：");
    for (const warning of result.warnings) {
      console.log(`- ${warning}`);
    }
  }

  process.exit(result.errors.length > 0 ? 1 : 0);
}

main();
