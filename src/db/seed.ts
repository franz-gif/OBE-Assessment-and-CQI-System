// Seeds institution settings, one admin and (optionally) fake sample users. Never real people or students.
//   SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD   required
//   SEED_SAMPLE_PASSWORD                    optional: also create the fake sample users with this password
import { eq } from "drizzle-orm";
import { getDb } from "./index";
import { institutionSettings, users } from "./schema";
import { runMigrations } from "./migrate";
import { createUser } from "../server/users";
import { DEFAULT_SETTINGS } from "../server/settings";
import type { Role } from "../lib/roles";

const SAMPLE_USERS: { email: string; name: string; roles: Role[] }[] = [
  { email: "faculty1@example.edu", name: "Sample Faculty One", roles: ["faculty"] },
  { email: "faculty2@example.edu", name: "Sample Faculty Two", roles: ["faculty"] },
  { email: "sochair@example.edu", name: "Sample SO Committee Chair", roles: ["so_chair", "faculty"] },
  { email: "programchair@example.edu", name: "Sample Program Chair", roles: ["program_chair", "faculty"] },
  { email: "dean@example.edu", name: "Sample Dean", roles: ["dean"] },
];

async function main() {
  const adminEmail = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const adminPassword = process.env.SEED_ADMIN_PASSWORD;
  if (!adminEmail || !adminPassword) throw new Error("Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD (see .env.example).");

  await runMigrations();
  const db = getDb();

  await db.insert(institutionSettings).values({ id: 1, ...DEFAULT_SETTINGS }).onConflictDoNothing();

  const seed = async (u: { email: string; name: string; roles: Role[] }, password: string) => {
    if (await db.query.users.findFirst({ where: eq(users.email, u.email) })) return console.log(`exists  ${u.email}`);
    const r = await createUser(db, null, { ...u, password });
    if (!r.ok) throw new Error(`${u.email}: ${r.error}`);
    console.log(`created ${u.email} (${u.roles.join(", ")})`);
  };

  await seed({ email: adminEmail, name: "System Administrator", roles: ["admin"] }, adminPassword);
  const samplePw = process.env.SEED_SAMPLE_PASSWORD;
  if (samplePw) for (const u of SAMPLE_USERS) await seed(u, samplePw);
  console.log("Seed complete. New accounts must change their password at first sign-in.");
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
