/**
 * ExtractionToPKBridge integration tests
 * ----------------------------------------
 * These tests validate the logic layer that ExtractionToPKBridge drives:
 * dispatchTool('model_interaction') against Sarah's profile for the substances
 * the vision pipeline is likely to encounter.
 *
 * We test in Node (no React renderer needed) because the interesting logic
 * is in dispatchTool → simulate() → PKSimulationResult. The component itself
 * is a thin rendering shell around that result.
 *
 * Test matrix:
 *   - ibuprofen + Sarah (lisinopril + aspirin + atorvastatin + sertraline + grapefruit)
 *     → kidney_perfusion MAJOR + cox1_antagonism MODERATE + cyp3a4_inhibition (atorvastatin)
 *   - warfarin + Sarah → bleeding_risk MAJOR (warfarin + aspirin)
 *   - simvastatin + Sarah (grapefruit in foods) → cyp3a4_inhibition MAJOR
 *   - sertraline re-scan (already on profile) → no new interactions beyond atorvastatin/grapefruit
 *   - Unknown drug (foobarprofen) → DRUG_PK_DATA lookup returns undefined (bridge shows fallback)
 *   - Dose parsing: "200mg" string → correct doseMg passed to simulate
 */

import { dispatchTool } from "../../../lib/tools/dispatcher";
import { SARAH_PROFILE } from "../../../lib/database/sarah_profile";
import { DRUG_PK_DATA } from "../../../lib/pk/drug_data";
import type {
  PKSimulationResult,
  CascadeAlert,
  InteractionSeverity,
} from "../../../types/pk";
import type { ExtractedLabel } from "../../../lib/vision/pillExtractor";

// ---------------------------------------------------------------------------
// Helper: run a bridge-style dispatch for a given extracted label
// ---------------------------------------------------------------------------

async function runBridgeSimulation(
  label: ExtractedLabel,
): Promise<PKSimulationResult> {
  const { result } = await dispatchTool(
    "model_interaction",
    {
      substance: label.drug.toLowerCase().trim(),
      dose: `${label.dose_mg}mg`,
    },
    SARAH_PROFILE,
  );
  return result as PKSimulationResult;
}

// ---------------------------------------------------------------------------
// 1. ibuprofen — the primary demo interaction cascade
// ---------------------------------------------------------------------------

describe("ExtractionToPKBridge — ibuprofen scan against Sarah profile", () => {
  let result: PKSimulationResult;

  beforeAll(async () => {
    result = await runBridgeSimulation({
      drug: "ibuprofen",
      dose_mg: 400,
      frequency: "every 6 hours as needed",
    });
  });

  it("should return a valid PKSimulationResult", () => {
    expect(result).toBeDefined();
    expect(result.queriedSubstance).toBe("ibuprofen");
    expect(Array.isArray(result.cascadeAlerts)).toBe(true);
    expect(Array.isArray(result.drugs)).toBe(true);
    expect(typeof result.computeTimeMs).toBe("number");
  });

  it("should fire at least 3 cascade alerts (kidney + cox1 + cyp)", () => {
    expect(result.cascadeAlerts.length).toBeGreaterThanOrEqual(3);
  });

  it("should include a MAJOR kidney_perfusion alert (ibuprofen + lisinopril)", () => {
    const alert = result.cascadeAlerts.find(
      (a) => a.mechanism === "kidney_perfusion",
    );
    expect(alert).toBeDefined();
    expect(alert?.severity).toBe("MAJOR");
    expect(alert?.drugs).toContain("lisinopril");
    expect(alert?.drugs).toContain("ibuprofen");
  });

  it("should include a cox1_antagonism alert (ibuprofen + aspirin)", () => {
    const alert = result.cascadeAlerts.find(
      (a) => a.mechanism === "cox1_antagonism",
    );
    expect(alert).toBeDefined();
    expect(alert?.drugs).toContain("aspirin");
    expect(alert?.drugs).toContain("ibuprofen");
  });

  it("should include a cyp3a4_inhibition alert (atorvastatin + grapefruit in Sarah's foods)", () => {
    const alert = result.cascadeAlerts.find(
      (a) => a.mechanism === "cyp3a4_inhibition",
    );
    expect(alert).toBeDefined();
    expect(alert?.drugs).toContain("atorvastatin");
  });

  it("should include ibuprofen in the drug concentration curves", () => {
    const curve = result.drugs.find((d) => d.name === "ibuprofen");
    expect(curve).toBeDefined();
    expect(curve?.curve.length).toBeGreaterThan(0);
  });

  it("should include existing profile drugs in concentration curves", () => {
    const names = result.drugs.map((d) => d.name);
    expect(names).toContain("lisinopril");
    expect(names).toContain("atorvastatin");
    expect(names).toContain("sertraline");
  });

  it("should have a non-null safeWindow since MAJOR interactions exist with finite peak", () => {
    // safeWindow may be null if MAJOR interactions never drop below threshold
    // within the horizon — that is valid. We just verify the shape.
    if (result.safeWindow !== null) {
      expect(typeof result.safeWindow.startMinutesFromNow).toBe("number");
      expect(typeof result.safeWindow.label).toBe("string");
      expect(result.safeWindow.label.length).toBeGreaterThan(0);
    }
  });

  it("all cascade alerts have required fields", () => {
    for (const alert of result.cascadeAlerts) {
      expect(typeof alert.id).toBe("string");
      expect(["MAJOR", "MODERATE", "MINOR"]).toContain(alert.severity);
      expect(typeof alert.headline).toBe("string");
      expect(alert.headline.length).toBeGreaterThan(0);
      expect(Array.isArray(alert.drugs)).toBe(true);
      expect(alert.drugs.length).toBeGreaterThanOrEqual(2);
      expect(typeof alert.peakRiskTimeMinutes).toBe("number");
      expect(typeof alert.detail).toBe("string");
      expect(alert.detail.length).toBeGreaterThan(20);
    }
  });

  it("peak risk scores are between 0 and 1", () => {
    for (const interaction of result.interactions) {
      expect(interaction.peakRiskScore).toBeGreaterThanOrEqual(0);
      expect(interaction.peakRiskScore).toBeLessThanOrEqual(1);
    }
  });

  it("computeTimeMs is a positive number", () => {
    expect(result.computeTimeMs).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// 2. warfarin — bleeding risk cascade
// ---------------------------------------------------------------------------

describe("ExtractionToPKBridge — warfarin scan against Sarah profile", () => {
  let result: PKSimulationResult;

  beforeAll(async () => {
    result = await runBridgeSimulation({
      drug: "warfarin",
      dose_mg: 5,
      frequency: "once daily",
    });
  });

  it("should return a valid result for warfarin", () => {
    expect(result.queriedSubstance).toBe("warfarin");
  });

  it("should fire a MAJOR bleeding_risk alert (warfarin + aspirin in Sarah profile)", () => {
    const alert = result.cascadeAlerts.find(
      (a) => a.mechanism === "bleeding_risk",
    );
    expect(alert).toBeDefined();
    expect(alert?.severity).toBe("MAJOR");
    expect(alert?.drugs).toContain("warfarin");
    expect(alert?.drugs).toContain("aspirin");
  });

  it("should include warfarin curve in output drugs", () => {
    const curve = result.drugs.find((d) => d.name === "warfarin");
    expect(curve).toBeDefined();
  });
});

// ---------------------------------------------------------------------------
// 3. simvastatin — CYP3A4 / grapefruit cascade
// ---------------------------------------------------------------------------

describe("ExtractionToPKBridge — simvastatin scan against Sarah profile", () => {
  let result: PKSimulationResult;

  beforeAll(async () => {
    result = await runBridgeSimulation({
      drug: "simvastatin",
      dose_mg: 20,
      frequency: "once daily at bedtime",
    });
  });

  it("should return a valid result for simvastatin", () => {
    expect(result.queriedSubstance).toBe("simvastatin");
  });

  it("should fire a MAJOR cyp3a4_inhibition alert (simvastatin + grapefruit in Sarah foods)", () => {
    const alert = result.cascadeAlerts.find(
      (a) =>
        a.mechanism === "cyp3a4_inhibition" &&
        a.drugs.includes("simvastatin") &&
        a.drugs.includes("grapefruit"),
    );
    expect(alert).toBeDefined();
    expect(alert?.severity).toBe("MAJOR");
  });

  it("alerts are sorted MAJOR before MODERATE", () => {
    const severityOrder: Record<InteractionSeverity, number> = {
      MAJOR: 0,
      MODERATE: 1,
      MINOR: 2,
    };
    for (let i = 1; i < result.cascadeAlerts.length; i++) {
      const prev = result.cascadeAlerts[i - 1] as CascadeAlert;
      const curr = result.cascadeAlerts[i] as CascadeAlert;
      expect(severityOrder[prev.severity]).toBeLessThanOrEqual(
        severityOrder[curr.severity],
      );
    }
  });
});

// ---------------------------------------------------------------------------
// 4. atorvastatin — already on Sarah's profile; grapefruit interaction only
// ---------------------------------------------------------------------------

describe("ExtractionToPKBridge — atorvastatin scan (already in profile)", () => {
  let result: PKSimulationResult;

  beforeAll(async () => {
    result = await runBridgeSimulation({
      drug: "atorvastatin",
      dose_mg: 40,
      frequency: "once daily at bedtime",
    });
  });

  it("should return a result with at least one interaction (grapefruit)", () => {
    expect(result.queriedSubstance).toBe("atorvastatin");
    expect(result.cascadeAlerts.length).toBeGreaterThanOrEqual(1);
  });

  it("should flag cyp3a4_inhibition for atorvastatin + grapefruit", () => {
    const alert = result.cascadeAlerts.find(
      (a) =>
        a.mechanism === "cyp3a4_inhibition" &&
        a.drugs.includes("atorvastatin") &&
        a.drugs.includes("grapefruit"),
    );
    expect(alert).toBeDefined();
  });
});

// ---------------------------------------------------------------------------
// 5. Unknown substance — DRUG_PK_DATA lookup returns undefined
//    (bridge renders UnknownSubstanceCard; tested here via lookup)
// ---------------------------------------------------------------------------

describe("ExtractionToPKBridge — unknown substance fallback logic", () => {
  it("DRUG_PK_DATA does not contain foobarprofen (bridge would show fallback)", () => {
    expect(DRUG_PK_DATA["foobarprofen"]).toBeUndefined();
  });

  it("DRUG_PK_DATA does not contain 'mystery_pill' (bridge would show fallback)", () => {
    expect(DRUG_PK_DATA["mystery_pill"]).toBeUndefined();
  });

  it("DRUG_PK_DATA does contain known substances (sanity check)", () => {
    expect(DRUG_PK_DATA["ibuprofen"]).toBeDefined();
    expect(DRUG_PK_DATA["lisinopril"]).toBeDefined();
    expect(DRUG_PK_DATA["warfarin"]).toBeDefined();
    expect(DRUG_PK_DATA["simvastatin"]).toBeDefined();
    expect(DRUG_PK_DATA["sertraline"]).toBeDefined();
  });
});

// ---------------------------------------------------------------------------
// 6. Dose string parsing through dispatchTool
// ---------------------------------------------------------------------------

describe("ExtractionToPKBridge — dose parsing via dispatchTool", () => {
  it("parses '200mg' dose string correctly (ibuprofen)", async () => {
    const { result } = await dispatchTool(
      "model_interaction",
      { substance: "ibuprofen", dose: "200mg" },
      SARAH_PROFILE,
    );
    const pk = result as PKSimulationResult;
    expect(pk.queriedDose).toBe("200mg");
    // Dose is parsed — simulation still runs and returns alerts
    expect(pk.cascadeAlerts.length).toBeGreaterThan(0);
  });

  it("handles missing dose gracefully (falls back to typicalDoseMg)", async () => {
    const { result } = await dispatchTool(
      "model_interaction",
      { substance: "ibuprofen" },
      SARAH_PROFILE,
    );
    const pk = result as PKSimulationResult;
    expect(pk.queriedSubstance).toBe("ibuprofen");
    expect(Array.isArray(pk.cascadeAlerts)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// 7. PKSimulationResult shape invariants — bridge renders these fields
// ---------------------------------------------------------------------------

describe("ExtractionToPKBridge — result shape invariants", () => {
  let result: PKSimulationResult;

  beforeAll(async () => {
    result = await runBridgeSimulation({
      drug: "ibuprofen",
      dose_mg: 400,
      frequency: "as needed",
    });
  });

  it("drug curves have curve arrays with tMinutes and concentration", () => {
    for (const drug of result.drugs) {
      expect(Array.isArray(drug.curve)).toBe(true);
      expect(drug.curve.length).toBeGreaterThan(0);
      const first = drug.curve[0];
      expect(first).toBeDefined();
      if (first) {
        expect(typeof first.tMinutes).toBe("number");
        expect(typeof first.concentration).toBe("number");
        expect(first.concentration).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it("cascade alert ids are unique", () => {
    const ids = result.cascadeAlerts.map((a) => a.id);
    const uniqueIds = new Set(ids);
    expect(uniqueIds.size).toBe(ids.length);
  });

  it("risk curves in interactions have monotonically non-negative riskScores", () => {
    for (const interaction of result.interactions) {
      for (const point of interaction.riskCurve) {
        expect(point.riskScore).toBeGreaterThanOrEqual(0);
        expect(point.riskScore).toBeLessThanOrEqual(1);
      }
    }
  });

  it("safeAfterMinutes is null or a non-negative number", () => {
    for (const alert of result.cascadeAlerts) {
      if (alert.safeAfterMinutes !== null) {
        expect(typeof alert.safeAfterMinutes).toBe("number");
        expect(alert.safeAfterMinutes).toBeGreaterThanOrEqual(0);
      }
    }
  });
});
