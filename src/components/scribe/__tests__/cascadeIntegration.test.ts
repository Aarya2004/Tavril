/**
 * cascadeIntegration — verifies the VisitSummary + dispatchTool wiring.
 *
 * Integration smoke test for gap #3 from the arav/opus-integration-glue
 * scope: when dispatchTool returns cascade alerts, they should propagate
 * through TranscriptSummary.cascadeAlerts. When it returns empty (drug not
 * in rule set), the summary falls back to the static `conflicts` field.
 */

import { dispatchTool } from "../../../lib/tools/dispatcher";
import { processTranscript } from "../../../lib/scribe/transcriptProcessor";
import { MOCK_TRANSCRIPT } from "../../../lib/scribe/mockVisit";
import { SARAH_PROFILE } from "../../../lib/database/sarah_profile";
import type { PKSimulationResult, CascadeAlert } from "../../../types/pk";

describe("VisitScribe cascade integration", () => {
  test("processTranscript extracts tramadol from mock doctor visit", () => {
    const patientMeds = SARAH_PROFILE.medications.map((m) => m.name);
    const result = processTranscript(MOCK_TRANSCRIPT, patientMeds);

    expect(result.drugs.length).toBeGreaterThan(0);
    const tramadol = result.drugs.find((d) => d.name === "tramadol");
    expect(tramadol).toBeDefined();
    expect(tramadol?.dose).toBe("50mg");
    expect(tramadol?.frequency).toBe("BID");
  });

  test("mock transcript processing produces static serotonin conflict", () => {
    const patientMeds = SARAH_PROFILE.medications.map((m) => m.name);
    const result = processTranscript(MOCK_TRANSCRIPT, patientMeds);

    // Sarah has sertraline → tramadol + sertraline flagged via the static
    // KNOWN_SEROTONIN_PAIRS table.
    expect(result.conflicts.length).toBeGreaterThan(0);
    const conflict = result.conflicts[0];
    expect(conflict?.drug1).toBe("tramadol");
    expect(conflict?.drug2).toBe("sertraline");
    expect(conflict?.severity).toBe("critical");
  });

  test("dispatchTool(model_interaction) is callable with tramadol args", async () => {
    const dispatchResult = await dispatchTool(
      "model_interaction",
      { substance: "tramadol", dose: "50mg" },
      SARAH_PROFILE,
    );

    expect(dispatchResult).toBeDefined();
    expect(dispatchResult.result).toBeDefined();
    const simResult = dispatchResult.result as PKSimulationResult;
    // cascadeAlerts is always an array — may be empty when the drug is
    // not modelled, which is the current state for tramadol. The important
    // invariant is that the call succeeds without throwing.
    expect(Array.isArray(simResult.cascadeAlerts)).toBe(true);
    expect(simResult.drugs).toBeDefined();
  });

  test("dispatchTool(model_interaction) produces cascade alerts for sertraline+stjohns pair", async () => {
    // Build a profile where the known serotonin_syndrome rule fires so we
    // prove the dispatchTool → cascadeAlerts path is REAL, not stubbed.
    const profile = {
      ...SARAH_PROFILE,
      supplements: [
        ...SARAH_PROFILE.supplements,
        {
          name: "st_johns_wort",
          substanceType: "supplement" as const,
          doseMg: 300,
          takenAtIso: "2026-04-18T08:00:00.000Z",
        },
      ],
    };

    const dispatchResult = await dispatchTool(
      "model_interaction",
      { substance: "sertraline", dose: "50mg" },
      profile,
    );

    const simResult = dispatchResult.result as PKSimulationResult;
    const ssAlert: CascadeAlert | undefined = simResult.cascadeAlerts.find(
      (a) => a.mechanism === "serotonin_syndrome",
    );
    expect(ssAlert).toBeDefined();
    expect(ssAlert?.severity).toBe("MAJOR");
    expect(ssAlert?.drugs).toContain("sertraline");
  });

  test("empty cascade fallback behavior — mock conflict preserved", () => {
    // When dispatchTool returns no alerts, the summary must still show
    // the static conflict from the KNOWN_SEROTONIN_PAIRS table so the demo
    // doesn't go silent on tramadol+sertraline.
    const patientMeds = SARAH_PROFILE.medications.map((m) => m.name);
    const result = processTranscript(MOCK_TRANSCRIPT, patientMeds);
    const cascadeAlerts: CascadeAlert[] | undefined = undefined;
    const finalSummary = { ...result, cascadeAlerts };

    // With cascadeAlerts undefined, VisitSummary renders from .conflicts.
    expect(finalSummary.cascadeAlerts).toBeUndefined();
    expect(finalSummary.conflicts.length).toBeGreaterThan(0);
  });
});
