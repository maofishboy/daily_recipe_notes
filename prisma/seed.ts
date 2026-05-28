import { hash } from "bcryptjs";
import { UserRole } from "@prisma/client";
import { prisma } from "../lib/prisma";

const systemCategories = [
  { name: "懶人料理", slug: "quick-easy", sortOrder: 10 },
  { name: "肉食", slug: "main-dish", sortOrder: 20 },
  { name: "蔬食 / 副食", slug: "side-dish", sortOrder: 30 },
  { name: "湯品", slug: "soup", sortOrder: 40 },
  { name: "飯麵食", slug: "noodles", sortOrder: 50 },
  { name: "輕食 / 點心", slug: "breakfast-snack", sortOrder: 60 },
  { name: "甜點 / 飲品", slug: "dessert-drink", sortOrder: 70 }
];

async function normalizeSystemCategories() {
  const staleCategory = await prisma.category.findFirst({
    where: {
      isSystem: true,
      slug: "noodles-rice"
    },
    select: {
      id: true
    }
  });

  if (staleCategory) {
    const recipeCount = await prisma.recipe.count({
      where: {
        categoryId: staleCategory.id
      }
    });

    if (recipeCount === 0) {
      await prisma.category.delete({
        where: {
          id: staleCategory.id
        }
      });
    } else {
      await prisma.category.update({
        where: {
          id: staleCategory.id
        },
        data: {
          name: "飯麵食",
          slug: "noodles",
          sortOrder: 50
        }
      });
    }
  }
}

async function seedSystemCategories() {
  await normalizeSystemCategories();

  for (const category of systemCategories) {
    await prisma.category.upsert({
      where: {
        slug: category.slug
      },
      update: {
        name: category.name,
        sortOrder: category.sortOrder,
        isSystem: true,
        userId: null
      },
      create: {
        name: category.name,
        slug: category.slug,
        sortOrder: category.sortOrder,
        isSystem: true,
        userId: null
      }
    });
  }
}

async function seedAdminUser() {
  const username = process.env.ADMIN_USER;
  const password = process.env.ADMIN_PASSWORD;

  if (!username || !password) {
    console.warn("Skipping admin seed because ADMIN_USER or ADMIN_PASSWORD is missing.");
    return;
  }

  const passwordHash = await hash(password, 12);

  const user = await prisma.user.upsert({
    where: {
      username
    },
    update: {
      passwordHash,
      role: UserRole.ADMIN
    },
    create: {
      username,
      passwordHash,
      role: UserRole.ADMIN
    }
  });

  await prisma.shoppingList.upsert({
    where: {
      userId: user.id
    },
    update: {},
    create: {
      userId: user.id,
      name: "我的購物清單"
    }
  });
}

async function main() {
  await seedSystemCategories();
  await seedAdminUser();
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
