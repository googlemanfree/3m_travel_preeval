import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { clearAllClientCaches, registerQueryClient } from "../client/src/lib/queryClientRegistry";

describe("isolation des sessions : cache vidé au changement de compte", () => {
  it("les données de l'ancien compte disparaissent du cache", async () => {
    const client = new QueryClient();
    registerQueryClient(client);
    client.setQueryData(["clientSpace", "myReceipts"], { dossiers: [{ id: "online:1", dossierNumber: "ANCIEN-COMPTE" }] });
    client.setQueryData(["candidate", "profile"], { fullName: "Ancien Compte" });
    expect(client.getQueryData(["candidate", "profile"])).toBeTruthy();
    clearAllClientCaches();
    expect(client.getQueryData(["clientSpace", "myReceipts"])).toBeUndefined();
    expect(client.getQueryData(["candidate", "profile"])).toBeUndefined();
    expect(client.getQueryCache().getAll()).toHaveLength(0);
  });
  it("sans client enregistré, l'appel ne plante pas", () => {
    expect(() => clearAllClientCaches()).not.toThrow();
  });
});
