import bcrypt from "bcrypt";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/prisma/client.js";
import { email, name, password, audit } from "./modules/contracts.js";
import { z } from "zod";
const input = z
  .object({
    BOOTSTRAP_EMAIL: email,
    BOOTSTRAP_PASSWORD: password,
    INSTITUTION_SLUG: z.string().regex(/^[a-z0-9-]{2,64}$/),
    INSTITUTION_NAME: name,
    ADMIN_NAME: name,
  })
  .parse(process.env);
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});
try {
  const passwordHash = await bcrypt.hash(input.BOOTSTRAP_PASSWORD, 12);
  await db.$transaction(async (tx) => {
    const institution = await tx.institution.create({
      data: { slug: input.INSTITUTION_SLUG, name: input.INSTITUTION_NAME },
    });
    const account = await tx.account.upsert({
      where: { email: input.BOOTSTRAP_EMAIL },
      create: {
        email: input.BOOTSTRAP_EMAIL,
        name: input.ADMIN_NAME,
        passwordHash,
      },
      update: {},
    });
    const m = await tx.membership.create({
      data: {
        institutionId: institution.id,
        accountId: account.id,
        roleName: "ADMIN",
      },
    });
    await audit(tx, institution.id, account.id, "institution.bootstrap", m.id);
  });
  console.log("Institution and administrator membership created.");
} finally {
  await db.$disconnect();
}
