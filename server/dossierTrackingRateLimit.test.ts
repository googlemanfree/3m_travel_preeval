import { describe, expect, it, vi } from "vitest";

vi.mock("./db", () => ({ getDb: async () => null }));

import { dossierTrackingRouter } from "./routers/dossierTracking";

describe("suivi par code : essais limités par connexion", () => {
  it("les 30 premiers essais reçoivent le message uniforme, le 31e est refusé, une autre connexion reste servie", async () => {
    const make = (ip: string) => (dossierTrackingRouter as any).createCaller({ req: { headers: { "x-forwarded-for": ip }, socket: {} }, res: {}, user: null });
    const attacker = make("198.51.100.10");
    const codes: string[] = [];
    for (let i = 0; i < 33; i += 1) {
      try { await attacker.view({ token: `abcdefg${String(i).padStart(2, "0")}` }); } catch (error: any) { codes.push(error.code); }
    }
    expect(codes.slice(0, 30).every((code) => code === "NOT_FOUND")).toBe(true);
    expect(codes.slice(30)).toEqual(["TOO_MANY_REQUESTS", "TOO_MANY_REQUESTS", "TOO_MANY_REQUESTS"]);
    await expect(make("198.51.100.11").view({ token: "zzzzzzzz01" })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
