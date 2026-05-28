import path from "node:path";
import { expect, test } from "@playwright/test";
import { createBasicRecipe, loginAsAdmin, logout } from "./helpers";

const smokeImagePath = path.resolve(process.cwd(), "e2e", "fixtures", "smoke.png");

test("redirects unauthenticated recipe access to login", async ({ page }) => {
  await page.goto("/recipes");
  await page.waitForURL("**/login");
  await expect(page).toHaveURL(/\/login$/);
});

test("admin can log in and reach account page", async ({ page }) => {
  await loginAsAdmin(page);
  await page.goto("/account");
  await expect(page).toHaveURL(/\/account(\?|$)/);
  await expect(page.locator("main")).toBeVisible();
});

test("admin can create a basic recipe", async ({ page }) => {
  await loginAsAdmin(page);
  const { recipeTitle } = await createBasicRecipe(page);

  await expect(page.locator("h1")).toContainText(recipeTitle);
  await expect(page).toHaveURL(/\/recipes\/.+/);
});

test("admin can add a recipe to shopping list", async ({ page }) => {
  await loginAsAdmin(page);
  const { recipeTitle } = await createBasicRecipe(page);

  await page
    .locator('form:has(input[name="recipeId"]):has(input[name="servings"][type="hidden"]) button[type="submit"]')
    .click();

  await page.waitForURL(/\/shopping-list\?message=recipe-added$/, { waitUntil: "commit" });
  await expect(page.locator("body")).toContainText(recipeTitle);
});

test("admin can open cooking mode for a recipe", async ({ page }) => {
  await loginAsAdmin(page);
  const { recipeTitle, recipePath } = await createBasicRecipe(page);

  await page.goto(`${recipePath}/cook?servings=1`);
  await expect(page).toHaveURL(/\/cook\?servings=1$/);
  await expect(page.locator("body")).toContainText(recipeTitle);
  await expect(page.locator("body")).toContainText("Timer");
});

test("admin can create a pantry tool item", async ({ page }) => {
  const toolName = `E2E Tool ${Date.now()}`;
  const toolForm = page
    .locator("form")
    .filter({ has: page.locator('input[name="type"][value="tool"]') })
    .filter({ has: page.locator('input[name="name"]') })
    .first();

  await loginAsAdmin(page);
  await page.goto("/tools?type=tool&mode=new");
  await page.locator('input[name="name"]').fill(toolName);
  await page.locator('input[name="brand"]').fill("Playwright");
  await page.locator('textarea[name="description"]').fill("Tool from E2E smoke test");
  await toolForm.locator('button[type="submit"]').click();

  await page.waitForURL(/\/tools\?type=tool&message=created$/);
  await expect(page.locator("body")).toContainText(toolName);
});

test("admin can link a seasoning to a recipe from pantry", async ({ page }) => {
  const seasoningName = `E2E Seasoning ${Date.now()}`;
  const seasoningForm = page
    .locator("form")
    .filter({ has: page.locator('input[name="type"][value="seasoning"]') })
    .filter({ has: page.locator('input[name="name"]') })
    .first();

  await loginAsAdmin(page);
  const { recipeTitle, recipePath } = await createBasicRecipe(page);

  await page.goto("/tools?type=seasoning&mode=new");
  await page.locator('input[name="name"]').fill(seasoningName);
  await page.locator('textarea[name="description"]').fill("Seasoning for linked recipe smoke test");
  await seasoningForm.locator('button[type="submit"]').click();
  await page.waitForURL(/\/tools\?type=seasoning&message=created$/);

  await page.locator('a[href*="type=seasoning&item="]').filter({ hasText: seasoningName }).first().click();
  await page.waitForURL(/\/tools\?type=seasoning&item=/);
  await page.locator('a[href*="type=seasoning&edit="]').click();
  await page.waitForURL(/\/tools\?type=seasoning&edit=/);

  await page
    .locator("label")
    .filter({ hasText: recipeTitle })
    .locator('input[name="linkedRecipeId"]')
    .check({ force: true });
  await page.locator('form:has(input[name="itemId"]) button[type="submit"]').first().click();

  await page.waitForURL(/\/tools\?type=seasoning&message=updated$/);
  await page.goto(recipePath);
  await expect(page.locator("body")).toContainText(seasoningName);
});

test("admin can generate invite link and register a new user", async ({ page }) => {
  const username = `e2e_user_${Date.now()}`;
  const password = "playwright123";

  await loginAsAdmin(page);
  await page.goto("/account");
  await page.locator('form:has(input[name="suggestedUsername"]) button[type="submit"]').click();
  await page.waitForURL(/\/account\?message=invite-created&invite=/);

  const inviteLink = await page.locator("code").textContent();
  expect(inviteLink).toBeTruthy();

  await logout(page);
  await page.goto(inviteLink!.trim());

  await page.locator('input[name="username"]').fill(username);
  await page.locator('input[name="password"]').fill(password);
  await page.locator('input[name="confirmPassword"]').fill(password);
  await page.locator('button[type="submit"]').click();

  await page.waitForURL(/\/account\?message=register-success$/);
  await expect(page.locator("body")).toContainText(username);
});

test("admin can save personal AI settings from account page", async ({ page }) => {
  await loginAsAdmin(page);
  await page.goto("/account");

  await page.locator('input[name="aiModel"]').fill("gpt-4.1-mini");
  await page.locator('input[name="aiApiKey"]').fill("test-key-for-ui-save");
  await page
    .locator("form")
    .filter({ has: page.locator('input[name="aiModel"]') })
    .locator('button[type="submit"]')
    .click();

  await page.waitForURL(/\/account\?message=ai-settings-saved$/);
  await expect(page.locator("body")).toContainText("gpt-4.1-mini");

  const toggleForm = page
    .locator("form")
    .filter({ has: page.locator('input[name="nextAiNutritionEnabled"]') })
    .first();
  const nextToggleValue = await toggleForm.locator('input[name="nextAiNutritionEnabled"]').inputValue();

  if (nextToggleValue === "true") {
    await toggleForm.locator("label").click();
    await page.waitForURL(/\/account\?message=ai-enabled$/);
  }
});

test("admin can edit and delete a recipe", async ({ page }) => {
  await loginAsAdmin(page);
  const { recipePath } = await createBasicRecipe(page);
  const editForm = page
    .locator("form")
    .filter({ has: page.locator('input[name="recipeId"]') })
    .filter({ has: page.locator('input[name="title"]') })
    .first();

  await page.goto(`${recipePath}/edit`);
  await expect(editForm.locator('input[name="title"]')).toBeVisible();
  await editForm.locator('input[name="title"]').fill("Edited E2E Recipe");
  await page.locator('button[form="edit-recipe-form"][type="submit"]').click();

  await page.waitForURL(/\/recipes\/[^/?]+\?message=updated$/);
  await expect(page.locator("h1")).toContainText("Edited E2E Recipe");

  await page.goto(`${recipePath}/edit`);
  await page.locator('form:has(button.btn-danger) button[type="submit"]').click();
  await page.waitForURL(/\/recipes\?message=deleted$/);
  await expect(page).toHaveURL(/\/recipes\?message=deleted$/);
});

test("admin can update and delete a pantry tool item", async ({ page }) => {
  const initialName = `E2E Tool ${Date.now()}`;
  const editedName = `${initialName} Updated`;
  const toolForm = page
    .locator("form")
    .filter({ has: page.locator('input[name="type"][value="tool"]') })
    .filter({ has: page.locator('input[name="name"]') })
    .first();

  await loginAsAdmin(page);
  await page.goto("/tools?type=tool&mode=new");
  await page.locator('input[name="name"]').fill(initialName);
  await toolForm.locator('button[type="submit"]').click();
  await page.waitForURL(/\/tools\?type=tool&message=created$/);

  await page.locator('a[href*="type=tool&item="]').filter({ hasText: initialName }).first().click();
  await page.waitForURL(/\/tools\?type=tool&item=/);
  await page.locator('a[href*="type=tool&edit="]').click();
  await page.waitForURL(/\/tools\?type=tool&edit=/);

  await page.locator('input[name="name"]').fill(editedName);
  await page.locator('form:has(input[name="itemId"]) button[type="submit"]').first().click();
  await page.waitForURL(/\/tools\?type=tool&message=updated$/);
  await expect(page.locator("body")).toContainText(editedName);

  await page.locator('a[href*="type=tool&item="]').filter({ hasText: editedName }).first().click();
  await page.waitForURL(/\/tools\?type=tool&item=/);
  await page.locator('form:has(input[name="itemId"]) button[type="submit"]').click();
  await page.waitForURL(/\/tools\?type=tool&message=deleted$/);
  await expect(page.locator("body")).not.toContainText(editedName);
});

test("admin can create a recipe with an uploaded image", async ({ page }) => {
  const recipeTitle = `E2E Image Recipe ${Date.now()}`;

  await loginAsAdmin(page);
  await page.goto("/recipes/new");
  const recipeForm = page
    .locator("form")
    .filter({ has: page.locator('input[name="title"]') })
    .first();

  await expect(recipeForm.locator('input[name="title"]')).toBeVisible();
  await recipeForm.locator('input[name="title"]').fill(recipeTitle);
  await recipeForm.locator('textarea[name="description"]').fill("Recipe with uploaded image");
  await recipeForm.locator('input[name="ingredientName"]').first().fill("Milk");
  await recipeForm.locator('input[name="ingredientQuantity"]').first().fill("1");
  await recipeForm.locator('select[name="ingredientUnit"]').first().selectOption("ml");
  await recipeForm.locator('input[name="stepDescription"]').first().fill("Mix and finish the recipe.");
  await recipeForm.locator('input[name="image"]').setInputFiles(smokeImagePath);
  await page.locator('button[form="new-recipe-form"][type="submit"]').click();

  await page.waitForURL(/\/recipes\/(?!new(?:\?|$))[^/?]+(?:\?|$)/);
  await expect(page.locator("h1")).toContainText(recipeTitle);
  await expect(page.locator(`img[alt="${recipeTitle}"]`)).toBeVisible();
});

test("admin can create and remove a pantry tool image", async ({ page }) => {
  const toolName = `E2E Tool Image ${Date.now()}`;
  const toolForm = page
    .locator("form")
    .filter({ has: page.locator('input[name="type"][value="tool"]') })
    .filter({ has: page.locator('input[name="name"]') })
    .first();
  const detailImage = page.locator(
    `img[alt="${toolName}"][sizes="(min-width: 1280px) 24vw, 100vw"]`
  );

  await loginAsAdmin(page);
  await page.goto("/tools?type=tool&mode=new");
  await page.locator('input[name="name"]').fill(toolName);
  await page.locator('textarea[name="description"]').fill("Tool with uploaded image");
  await page.locator('input[name="image"]').setInputFiles(smokeImagePath);
  await toolForm.locator('button[type="submit"]').click();

  await page.waitForURL(/\/tools\?type=tool&message=created$/);
  await page.locator('a[href*="type=tool&item="]').filter({ hasText: toolName }).first().click();
  await page.waitForURL(/\/tools\?type=tool&item=/);
  await expect(detailImage).toBeVisible();

  await page.locator('a[href*="type=tool&edit="]').click();
  await page.waitForURL(/\/tools\?type=tool&edit=/);
  await page.locator('input[name="removeImage"]').check({ force: true });
  await page.locator('form:has(input[name="itemId"]) button[type="submit"]').first().click();

  await page.waitForURL(/\/tools\?type=tool&message=updated$/);
  await page.locator('a[href*="type=tool&item="]').filter({ hasText: toolName }).first().click();
  await page.waitForURL(/\/tools\?type=tool&item=/);
  await expect(detailImage).toHaveCount(0);
});
