-- AlterTable
ALTER TABLE "users" ADD COLUMN     "ai_api_key_encrypted" TEXT,
ADD COLUMN     "ai_model" TEXT,
ADD COLUMN     "ai_nutrition_enabled" BOOLEAN NOT NULL DEFAULT false;
