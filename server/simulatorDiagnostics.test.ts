import { describe, expect, it } from "vitest";
import { claimSimulatorAlert } from "./routers/simulatorDiagnostics";

describe("diagnostics de simulateur", () => {
  it("évite les notifications administratives répétées pour un même simulateur", () => {
    const route = "/canada";
    const simulator = "canada_score";
    const key = `${route}:${simulator}:test-${Date.now()}`;

    expect(claimSimulatorAlert(key, 1_000_000)).toBe(true);
    expect(claimSimulatorAlert(key, 1_001_000)).toBe(false);
    expect(claimSimulatorAlert(key, 1_901_000)).toBe(true);
  });
});

import { INCIDENT_ALERT_THRESHOLD, recordSimulatorIncident, resetSimulatorIncidents } from "./routers/simulatorDiagnostics";

describe("alerte à partir de 3 incidents en 24 h", () => {
  it("compte seulement les incidents des dernières 24 h", () => {
    resetSimulatorIncidents();
    const key = "/canada:canada_score";
    const t0 = 10_000_000_000;
    expect(INCIDENT_ALERT_THRESHOLD).toBe(3);
    expect(recordSimulatorIncident(key, t0)).toBe(1);
    expect(recordSimulatorIncident(key, t0 + 3_600_000)).toBe(2);
    expect(recordSimulatorIncident(key, t0 + 7_200_000)).toBe(3);
    // 25 h après le premier : les deux premiers sont sortis de la fenêtre de 24 h, il reste le 3e et le nouveau
    expect(recordSimulatorIncident(key, t0 + 25 * 3_600_000)).toBe(2);
    // un autre simulateur a son propre compteur
    expect(recordSimulatorIncident("/etudes:study_evaluation", t0)).toBe(1);
  });
});
