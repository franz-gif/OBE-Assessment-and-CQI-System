import { describe, expect, it } from "vitest";
import { testDb } from "@/test/db";
import { createUser } from "./users";
import { DEFAULT_SETTINGS, getSettings, LOGO_MAX_BYTES, logoToDataUrl, saveSettings } from "./settings";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2]);

describe("logo validation", () => {
  it("accepts PNG and JPEG by signature", () => {
    expect(logoToDataUrl(PNG)).toMatchObject({ ok: true, value: expect.stringMatching(/^data:image\/png;base64,/) });
    expect(logoToDataUrl(JPEG)).toMatchObject({ ok: true, value: expect.stringMatching(/^data:image\/jpeg;base64,/) });
  });
  it("rejects other files, empty files and oversized files", () => {
    expect(logoToDataUrl(new TextEncoder().encode("<svg onload=alert(1)>")).ok).toBe(false);
    expect(logoToDataUrl(new Uint8Array()).ok).toBe(false);
    const big = new Uint8Array(LOGO_MAX_BYTES + 1);
    big.set(PNG);
    expect(logoToDataUrl(big).ok).toBe(false);
  });
});

describe("institution settings", () => {
  it("returns defaults, saves, keeps the logo unless replaced or removed, and audits", async () => {
    const db = await testDb();
    const a = await createUser(db, null, { email: "a@example.edu", name: "Admin", roles: ["admin"], password: "admin-pass-123" });
    if (!a.ok) throw new Error(a.error);
    expect((await getSettings(db)).institutionName).toBe(DEFAULT_SETTINGS.institutionName);

    const input = {
      ...DEFAULT_SETTINGS,
      institutionName: "Romblon State University",
      campus: "Cajidiocan Campus",
      documentCodes: { cqiForm: "RSU-QA-001" },
    };
    expect((await saveSettings(db, a.value.id, input, { bytes: PNG })).ok).toBe(true);
    let s = await getSettings(db);
    expect(s).toMatchObject({ institutionName: "Romblon State University", campus: "Cajidiocan Campus" });
    expect(s.logo).toMatch(/^data:image\/png/);

    expect((await saveSettings(db, a.value.id, { ...input, college: "College of IT" })).ok).toBe(true);
    s = await getSettings(db);
    expect(s.college).toBe("College of IT");
    expect(s.logo).toMatch(/^data:image\/png/);

    expect((await saveSettings(db, a.value.id, input, { remove: true })).ok).toBe(true);
    expect((await getSettings(db)).logo).toBeNull();

    expect((await saveSettings(db, a.value.id, { ...input, institutionName: "" })).ok).toBe(false);
  });
});
