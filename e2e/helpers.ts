import { expect, type Page } from "@playwright/test";

export async function loginAsAdmin(page: Page) {
  await page.goto("/login");
  await page.locator('input[name="username"]').fill("admin");
  await page.locator('input[name="password"]').fill("admin1234");
  await page.locator('button[type="submit"]').click();
  await page.waitForURL(/\/recipes(\?|$)/);
  await expect(page).toHaveURL(/\/recipes(\?|$)/);
}

export async function createBasicRecipe(page: Page) {
  const recipeTitle = `E2E Smoke ${Date.now()}`;

  await page.goto("/recipes/new");
  const recipeForm = page
    .locator("form")
    .filter({ has: page.locator('input[name="title"]') })
    .first();

  await expect(recipeForm.locator('input[name="title"]')).toBeVisible();
  await recipeForm.locator('input[name="title"]').fill(recipeTitle);
  await recipeForm.locator('textarea[name="description"]').fill("Playwright smoke test recipe");
  await recipeForm.locator('input[name="ingredientName"]').first().fill("Egg");
  await recipeForm.locator('input[name="ingredientQuantity"]').first().fill("2");
  await recipeForm.locator('select[name="ingredientUnit"]').first().selectOption("g");
  await recipeForm.locator('input[name="stepDescription"]').first().fill("Cook the ingredients until ready.");
  await page.locator('button[form="new-recipe-form"][type="submit"]').click();
  await page.waitForURL(/\/recipes\/(?!new(?:\?|$))[^/?]+(?:\?|$)/);
  await expect(page.locator("h1")).toContainText(recipeTitle);

  const recipePath = new URL(page.url()).pathname;

  return {
    recipeTitle,
    recipeUrl: page.url(),
    recipePath
  };
}

export async function logout(page: Page) {
  await page.context().clearCookies();
  await page.goto("/login");
  await expect(page).toHaveURL(/\/login(\?|$)/);
}
