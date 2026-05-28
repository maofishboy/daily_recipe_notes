import "server-only";

import { randomUUID } from "node:crypto";
import { DeleteObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

const DEFAULT_IMAGE_MAX_MB = 5;
const ALLOWED_IMAGE_TYPES = new Map<string, string>([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"]
]);

type R2Config = {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
  endpoint: string;
  publicBaseUrl: string;
};

function readR2Config(): R2Config | null {
  const accountId = process.env.R2_ACCOUNT_ID?.trim();
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();
  const bucketName = process.env.R2_BUCKET_NAME?.trim();
  const endpoint =
    process.env.R2_ENDPOINT?.trim() || (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : "");
  const publicBaseUrl = process.env.R2_PUBLIC_BASE_URL?.trim();

  if (
    !accountId ||
    !accessKeyId ||
    !secretAccessKey ||
    !bucketName ||
    !endpoint ||
    !publicBaseUrl
  ) {
    return null;
  }

  return {
    accountId,
    accessKeyId,
    secretAccessKey,
    bucketName,
    endpoint,
    publicBaseUrl: publicBaseUrl.replace(/\/$/, "")
  };
}

function createR2Client(config: R2Config) {
  return new S3Client({
    region: "auto",
    endpoint: config.endpoint,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey
    }
  });
}

export function isR2Configured() {
  return Boolean(readR2Config());
}

export function getImageUploadLimitMb() {
  const parsed = Number(process.env.R2_IMAGE_MAX_MB ?? DEFAULT_IMAGE_MAX_MB);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_IMAGE_MAX_MB;
}

export function readImageFile(formData: FormData, key: string) {
  const value = formData.get(key);

  if (!value || typeof value === "string") {
    return null;
  }

  return value.size > 0 ? value : null;
}

function validateImageFile(file: File) {
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    throw new Error("IMAGE_TYPE_INVALID");
  }

  const maxBytes = getImageUploadLimitMb() * 1024 * 1024;

  if (file.size > maxBytes) {
    throw new Error("IMAGE_TOO_LARGE");
  }
}

export async function uploadImageFile(options: { file: File; folder: "recipes" | "pantry" }) {
  const config = readR2Config();

  if (!config) {
    throw new Error("R2_NOT_CONFIGURED");
  }

  validateImageFile(options.file);

  const extension = ALLOWED_IMAGE_TYPES.get(options.file.type);

  if (!extension) {
    throw new Error("IMAGE_TYPE_INVALID");
  }

  const objectKey = `${options.folder}/${randomUUID()}.${extension}`;
  const buffer = Buffer.from(await options.file.arrayBuffer());

  try {
    const client = createR2Client(config);

    await client.send(
      new PutObjectCommand({
        Bucket: config.bucketName,
        Key: objectKey,
        Body: buffer,
        ContentType: options.file.type,
        CacheControl: "public, max-age=31536000, immutable"
      })
    );
  } catch (error) {
    console.error("[r2] failed to upload object", {
      bucketName: config.bucketName,
      endpoint: config.endpoint,
      error
    });
    throw new Error("IMAGE_UPLOAD_FAILED");
  }

  return {
    imageKey: objectKey,
    imageUrl: `${config.publicBaseUrl}/${objectKey}`
  };
}

export async function deleteImageByKey(imageKey: string | null | undefined) {
  if (!imageKey) {
    return;
  }

  const config = readR2Config();

  if (!config) {
    return;
  }

  try {
    const client = createR2Client(config);

    await client.send(
      new DeleteObjectCommand({
        Bucket: config.bucketName,
        Key: imageKey
      })
    );
  } catch (error) {
    console.error("[r2] failed to delete object", {
      imageKey,
      error
    });
  }
}
