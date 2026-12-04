// Seeds institution settings, one admin and (optionally) fake sample users. Never real people or students.
//   SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD   required
//   SEED_SAMPLE_PASSWORD                    optional: also create the fake sample users with this password
import { eq } from "drizzle-orm";
import { getDb } from "./index";
import { courses, institutionSettings, programs, users } from "./schema";
import { runMigrations } from "./migrate";
import { createUser } from "../server/users";
import { DEFAULT_SETTINGS } from "../server/settings";
import type { Role } from "../lib/roles";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { OUTCOMES } from "./seed-data/outcomes";
import { seedOutcomes } from "../server/outcomes";
import { parseCurriculumMapDocx } from "../server/curriculum-import";
import { applyCurriculumImport } from "../server/curriculum";
import { DEFAULT_PROGRAM, OTHER_PROGRAMS, setUserPrograms } from "../server/programs";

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
  // BSIT plus the other CCS programs; more can be added by the Admin under Programs.
  await db.insert(programs).values([DEFAULT_PROGRAM, ...OTHER_PROGRAMS]).onConflictDoNothing();
  const program = (await db.query.programs.findFirst({ where: eq(programs.code, DEFAULT_PROGRAM.code) }))!;

  const seed = async (u: { email: string; name: string; roles: Role[] }, password: string) => {
    if (await db.query.users.findFirst({ where: eq(users.email, u.email) })) return console.log(`exists  ${u.email}`);
    const r = await createUser(db, null, { ...u, password });
    if (!r.ok) throw new Error(`${u.email}: ${r.error}`);
    if (!u.roles.includes("admin")) await setUserPrograms(db, r.value.id, [program.id]);
    console.log(`created ${u.email} (${u.roles.join(", ")})`);
  };

  await seed({ email: adminEmail, name: "System Administrator", roles: ["admin"] }, adminPassword);
  const samplePw = process.env.SEED_SAMPLE_PASSWORD;
  if (samplePw) for (const u of SAMPLE_USERS) await seed(u, samplePw);

  console.log((await seedOutcomes(db, program.id, OUTCOMES)) ? "created SOs and PIs" : "exists  SOs and PIs");

  // The real curriculum map is imported only from a local copy (reference_forms/ is never committed).
  const dir = "reference_forms/curriculum_map";
  const file = existsSync(dir) && readdirSync(dir).find((f) => f.toLowerCase().endsWith(".docx"));
  if (file && !(await db.select({ id: courses.id }).from(courses).where(eq(courses.programId, program.id)).limit(1)).length) {
    const admin = await db.query.users.findFirst({ where: eq(users.email, adminEmail) });
    const parsed = await parseCurriculumMapDocx(new Uint8Array(readFileSync(`${dir}/${file}`)));
    if (!parsed.ok) throw new Error(`${file}: ${parsed.error}`);
    const r = await applyCurriculumImport(db, admin!.id, program.id, parsed.value);
    if (!r.ok) throw new Error(`${file}: ${r.error}`);
    console.log(`imported curriculum map from ${file}: ${r.value.created} courses`);
  }
  console.log("Seed complete. New accounts must change their password at first sign-in.");
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
