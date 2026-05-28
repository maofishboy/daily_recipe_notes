import { hash } from "bcryptjs";
import { PrismaClient, UserRole } from "@prisma/client";

const prisma = new PrismaClient();

const systemCategories = [
  { name: "\u61f6\u4eba\u6599\u7406", slug: "quick-easy", sortOrder: 10 },
  { name: "\u8089\u98df", slug: "main-dish", sortOrder: 20 },
  { name: "\u852c\u98df / \u526f\u98df", slug: "side-dish", sortOrder: 30 },
  { name: "\u6e6f\u54c1", slug: "soup", sortOrder: 40 },
  { name: "\u98ef\u9eb5\u98df", slug: "noodles", sortOrder: 50 },
  { name: "\u8f15\u98df / \u9ede\u5fc3", slug: "breakfast-snack", sortOrder: 60 },
  { name: "\u751c\u9ede / \u98f2\u54c1", slug: "dessert-drink", sortOrder: 70 }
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

  if (!staleCategory) {
    return;
  }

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
    return;
  }

  await prisma.category.update({
    where: {
      id: staleCategory.id
    },
    data: {
      name: "\u98ef\u9eb5\u98df",
      slug: "noodles",
      sortOrder: 50
    }
  });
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
      name: "\u6211\u7684\u63a1\u8cb7\u6e05\u55ae"
    }
  });
}

async function main() {
  await seedSystemCategories();
  await seedAdminUser();
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error) => {
    console.error("Seed failed.", error);
    await prisma.$disconnect();
    process.exit(1);
  });
