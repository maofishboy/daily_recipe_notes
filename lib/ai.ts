import "server-only";

import { decryptUserSecret } from "@/lib/user-secrets";

type RecipeIngredientForAi = {
  name: string;
  quantity: string | null;
  unit: string | null;
  note: string | null;
  scalable: boolean;
};

type AiNutritionAvailability = {
  aiNutritionEnabled: boolean;
  aiApiKeyConfigured: boolean;
};

type StoredAiNutritionSettings = {
  aiNutritionEnabled: boolean;
  aiApiKeyEncrypted: string | null;
  aiModel: string | null;
};

type AiProvider = "openai" | "gemini";

export type NutritionEstimate = {
  caloriesKcal: string;
  proteinG: string;
  fatG: string;
  carbsG: string;
  model: string;
  notes: string | null;
};

const DEFAULT_AI_MODEL = "gpt-4.1-mini";
const OPENAI_API_URL = "https://api.openai.com/v1/chat/completions";
const GEMINI_API_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/models";
const NUTRITION_JSON_INSTRUCTIONS =
  "Estimate nutrition for one serving. Return JSON only with caloriesKcal, proteinG, fatG, carbsG as non-negative numbers, plus notes as a short Traditional Chinese summary of the main assumptions.";
const GEMINI_RETRYABLE_STATUSES = new Set([429, 500, 503]);

async function readAiErrorMessage(response: Response) {
  try {
    const payload = (await response.json()) as {
      error?: {
        message?: string;
        code?: string | number | null;
        status?: string | null;
      };
    };

    const message = payload.error?.message?.trim();
    const code = payload.error?.code?.toString().trim();
    const status = payload.error?.status?.trim();

    if (message && code) {
      return `${message} (${code})`.slice(0, 220);
    }

    if (message && status) {
      return `${message} (${status})`.slice(0, 220);
    }

    if (message) {
      return message.slice(0, 220);
    }
  } catch {
    // Ignore invalid JSON and fall back to the HTTP status text.
  }

  return `${response.status} ${response.statusText}`.trim();
}

function normalizeDecimalValue(value: unknown, errorCode: string) {
  const numeric = Number(value);

  if (!Number.isFinite(numeric) || numeric < 0) {
    throw new Error(errorCode);
  }

  return numeric.toFixed(2);
}

function normalizeEstimateNotes(value: unknown) {
  if (typeof value !== "string") {
    return null;
  }

  const notes = value.trim().replace(/\s+/g, " ");
  return notes ? notes.slice(0, 280) : null;
}

function buildIngredientLine(ingredient: RecipeIngredientForAi, servingsBase: number) {
  const quantityValue = ingredient.quantity ? Number(ingredient.quantity) : null;
  const normalizedQuantity =
    quantityValue !== null && Number.isFinite(quantityValue)
      ? ingredient.scalable
        ? quantityValue / servingsBase
        : quantityValue
      : null;

  const amountText =
    normalizedQuantity === null
      ? ingredient.unit || "to taste"
      : [normalizedQuantity.toFixed(2).replace(/\.?0+$/, ""), ingredient.unit]
          .filter(Boolean)
          .join(" ");

  const noteText = ingredient.note ? `, ${ingredient.note}` : "";

  return `${ingredient.name}, ${amountText || "to taste"}${noteText}`;
}

function extractJsonContent(content: unknown) {
  if (typeof content !== "string" || !content.trim()) {
    throw new Error("AI_RESPONSE_INVALID");
  }

  try {
    return JSON.parse(content) as Record<string, unknown>;
  } catch {
    throw new Error("AI_RESPONSE_INVALID");
  }
}

function detectAiProvider(model: string): AiProvider {
  const normalizedModel = model.trim().toLowerCase();

  if (normalizedModel.startsWith("gemini") || normalizedModel.startsWith("models/gemini")) {
    return "gemini";
  }

  return "openai";
}

function normalizeGeminiModel(model: string) {
  return model.trim().replace(/^models\//i, "");
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildNutritionPrompt(input: {
  title: string;
  servingsBase: number;
  ingredients: RecipeIngredientForAi[];
}) {
  const ingredientLines = input.ingredients
    .map((ingredient) => buildIngredientLine(ingredient, input.servingsBase))
    .join("\n");

  return `Recipe: ${input.title}\nPer serving ingredients:\n${ingredientLines}`;
}

function resolveStoredAiSettings(settings: StoredAiNutritionSettings) {
  const model = settings.aiModel?.trim() || DEFAULT_AI_MODEL;

  return {
    enabled: settings.aiNutritionEnabled,
    apiKey: settings.aiApiKeyEncrypted ? decryptUserSecret(settings.aiApiKeyEncrypted) : null,
    model,
    provider: detectAiProvider(model)
  };
}

async function requestOpenAiNutrition(apiKey: string, model: string, prompt: string) {
  let response: Response;

  try {
    response = await fetch(OPENAI_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        response_format: {
          type: "json_object"
        },
        messages: [
          {
            role: "system",
            content: NUTRITION_JSON_INSTRUCTIONS
          },
          {
            role: "user",
            content: prompt
          }
        ]
      })
    });
  } catch {
    throw new Error("AI_REQUEST_FAILED: Unable to reach the configured AI provider.");
  }

  if (!response.ok) {
    throw new Error(`AI_REQUEST_FAILED: ${await readAiErrorMessage(response)}`);
  }

  const payload = (await response.json()) as {
    choices?: Array<{
      message?: {
        content?: string | null;
      };
    }>;
  };

  return extractJsonContent(payload.choices?.[0]?.message?.content);
}

async function requestGeminiNutrition(apiKey: string, model: string, prompt: string) {
  const geminiModel = normalizeGeminiModel(model);
  const endpoint = `${GEMINI_API_BASE_URL}/${encodeURIComponent(geminiModel)}:generateContent`;
  const requestBody = {
    systemInstruction: {
      parts: [
        {
          text: NUTRITION_JSON_INSTRUCTIONS
        }
      ]
    },
    contents: [
      {
        role: "user",
        parts: [
          {
            text: prompt
          }
        ]
      }
    ],
    generationConfig: {
      temperature: 0,
      candidateCount: 1,
      maxOutputTokens: 120,
      thinkingConfig: {
        thinkingBudget: 0
      },
      responseMimeType: "application/json",
      responseSchema: {
        type: "OBJECT",
        properties: {
          caloriesKcal: { type: "NUMBER" },
          proteinG: { type: "NUMBER" },
          fatG: { type: "NUMBER" },
          carbsG: { type: "NUMBER" },
          notes: { type: "STRING" }
        },
        required: ["caloriesKcal", "proteinG", "fatG", "carbsG", "notes"]
      }
    }
  };

  for (let attempt = 0; attempt < 3; attempt += 1) {
    let response: Response;

    try {
      response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey
        },
        body: JSON.stringify(requestBody)
      });
    } catch {
      throw new Error("AI_REQUEST_FAILED: Unable to reach the configured AI provider.");
    }

    if (response.ok) {
      const payload = (await response.json()) as {
        candidates?: Array<{
          content?: {
            parts?: Array<{
              text?: string | null;
            }>;
          };
          finishReason?: string | null;
        }>;
        promptFeedback?: {
          blockReason?: string | null;
        };
      };

      const content = payload.candidates?.[0]?.content?.parts
        ?.map((part) => (typeof part.text === "string" ? part.text : ""))
        .find((part) => part.trim().length > 0);

      if (!content) {
        const feedback = payload.promptFeedback?.blockReason || payload.candidates?.[0]?.finishReason;

        if (feedback) {
          throw new Error(`AI_REQUEST_FAILED: Gemini returned no usable content (${feedback}).`);
        }

        throw new Error("AI_RESPONSE_INVALID");
      }

      return extractJsonContent(content);
    }

    if (GEMINI_RETRYABLE_STATUSES.has(response.status) && attempt < 2) {
      await sleep(800 * (attempt + 1));
      continue;
    }

    throw new Error(`AI_REQUEST_FAILED: ${await readAiErrorMessage(response)}`);
  }

  throw new Error("AI_REQUEST_FAILED: Gemini is temporarily unavailable. Please try again.");
}

export function canUseAiNutrition(settings: AiNutritionAvailability | null | undefined) {
  return Boolean(settings?.aiNutritionEnabled && settings?.aiApiKeyConfigured);
}

export async function estimateNutritionFromRecipe(
  input: {
    title: string;
    servingsBase: number;
    ingredients: RecipeIngredientForAi[];
  },
  settings: StoredAiNutritionSettings
) {
  const resolvedSettings = resolveStoredAiSettings(settings);

  if (!resolvedSettings.enabled) {
    throw new Error("AI_NUTRITION_DISABLED");
  }

  if (!resolvedSettings.apiKey) {
    throw new Error("AI_API_KEY_MISSING");
  }

  if (input.ingredients.length === 0) {
    throw new Error("AI_INGREDIENTS_REQUIRED");
  }

  const prompt = buildNutritionPrompt(input);
  const parsed =
    resolvedSettings.provider === "gemini"
      ? await requestGeminiNutrition(resolvedSettings.apiKey, resolvedSettings.model, prompt)
      : await requestOpenAiNutrition(resolvedSettings.apiKey, resolvedSettings.model, prompt);

  return {
    caloriesKcal: normalizeDecimalValue(parsed.caloriesKcal, "AI_RESPONSE_INVALID"),
    proteinG: normalizeDecimalValue(parsed.proteinG, "AI_RESPONSE_INVALID"),
    fatG: normalizeDecimalValue(parsed.fatG, "AI_RESPONSE_INVALID"),
    carbsG: normalizeDecimalValue(parsed.carbsG, "AI_RESPONSE_INVALID"),
    model: resolvedSettings.model,
    notes: normalizeEstimateNotes(parsed.notes)
  } satisfies NutritionEstimate;
}
