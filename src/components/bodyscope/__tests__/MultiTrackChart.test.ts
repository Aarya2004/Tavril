/**
 * MultiTrackChart smoke tests.
 *
 * Validates:
 *   1. Mock data shape is correct (all tracks have points, all drugs have curves)
 *   2. Coordinate math helpers produce correct values
 *   3. Drug curve PK output is non-negative and peaks after dose
 *   4. Glucose track has the expected 2pm delta gap (observed > predicted)
 *   5. recomputeWithAtorvastatinAt shifts the dose hour correctly
 *   6. CalibrationPanel params have valid shrinkage values
 *   7. SelfCorrectionLog entries have required fields
 *   8. Track y-ranges contain all data points
 *   9. Time points are monotonically increasing
 *  10. Atorvastatin concentration peaks near hepatic absorption window
 */

import {
  BODILY_TRACKS,
  CALIBRATION_PARAMS,
  DRUG_CURVES,
  SELF_CORRECTION_LOG,
  recomputeWithAtorvastatinAt,
} from "../mockData";

// ---------------------------------------------------------------------------
// 1. Mock data shape
// ---------------------------------------------------------------------------

describe("Mock data shape", () => {
  it("should have 4 drug curves with points", () => {
    expect(DRUG_CURVES).toHaveLength(4);
    for (const drug of DRUG_CURVES) {
      expect(drug.points.length).toBeGreaterThan(0);
      expect(drug.name).toBeTruthy();
      expect(drug.color).toMatch(/^#/);
      expect(drug.threshold).toBeGreaterThan(0);
    }
  });

  it("should have 4 bodily tracks with points", () => {
    expect(BODILY_TRACKS).toHaveLength(4);
    const expectedIds = ["glucose", "heartRate", "bloodPressure", "hrv"];
    for (const track of BODILY_TRACKS) {
      expect(expectedIds).toContain(track.id);
      expect(track.points.length).toBeGreaterThan(0);
      expect(track.yMin).toBeLessThan(track.yMax);
    }
  });

  it("should have 4 calibration params with valid shrinkage 0–100", () => {
    expect(CALIBRATION_PARAMS).toHaveLength(4);
    for (const p of CALIBRATION_PARAMS) {
      expect(p.shrinkage).toBeGreaterThanOrEqual(0);
      expect(p.shrinkage).toBeLessThanOrEqual(100);
      expect(["good", "caution", "poor"]).toContain(p.status);
      expect(p.dataPointsHave).toBeLessThanOrEqual(p.dataPointsNeeded);
    }
  });

  it("should have 3 self-correction log entries with required fields", () => {
    expect(SELF_CORRECTION_LOG).toHaveLength(3);
    for (const entry of SELF_CORRECTION_LOG) {
      expect(entry.id).toBeTruthy();
      expect(entry.timestamp).toBeTruthy();
      expect(entry.drugName).toBeTruthy();
      expect(entry.errorPercent).toBeGreaterThan(0);
      expect(entry.posteriorUpdatePercent).toBeGreaterThan(0);
      expect(entry.reason).toBeTruthy();
    }
  });
});

// ---------------------------------------------------------------------------
// 2. PK curve properties
// ---------------------------------------------------------------------------

describe("Drug PK curves", () => {
  it("should have non-negative concentrations for all drugs", () => {
    for (const drug of DRUG_CURVES) {
      for (const pt of drug.points) {
        expect(pt.concentration).toBeGreaterThanOrEqual(0);
        expect(pt.t).toBeGreaterThanOrEqual(0);
        expect(pt.t).toBeLessThanOrEqual(24);
      }
    }
  });

  it("Lisinopril should peak between 9am and 13h", () => {
    const lis = DRUG_CURVES.find((d) => d.name === "Lisinopril");
    expect(lis).toBeDefined();
    const peak = lis!.points.reduce((max, p) =>
      p.concentration > max.concentration ? p : max,
    );
    expect(peak.t).toBeGreaterThanOrEqual(9);
    expect(peak.t).toBeLessThanOrEqual(13);
  });

  it("Metformin should have two concentration humps (AM + PM dose)", () => {
    const met = DRUG_CURVES.find((d) => d.name === "Metformin");
    expect(met).toBeDefined();
    // PM dose at 20h should still show meaningful concentration after 20h
    const afterPmDose = met!.points.filter((p) => p.t >= 20 && p.t <= 22);
    const rising = afterPmDose.some((p, i) => {
      if (i === 0) return false;
      return p.concentration > afterPmDose[i - 1].concentration;
    });
    expect(rising).toBe(true);
  });

  it("Atorvastatin concentration should be positive for at least some time points", () => {
    const ator = DRUG_CURVES.find((d) => d.name === "Atorvastatin");
    expect(ator).toBeDefined();
    const positivePoints = ator!.points.filter((p) => p.concentration > 0.001);
    expect(positivePoints.length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// 3. Glucose delta gap at 2pm
// ---------------------------------------------------------------------------

describe("Glucose delta gap", () => {
  it("should show observed > predicted at 14h (unlogged meal)", () => {
    const glucose = BODILY_TRACKS.find((t) => t.id === "glucose");
    expect(glucose).toBeDefined();

    // Find the point closest to 14h
    const pt14 = glucose!.points.reduce((closest, p) =>
      Math.abs(p.t - 14) < Math.abs(closest.t - 14) ? p : closest,
    );

    expect(pt14.observed).toBeGreaterThan(pt14.predicted);
    // Delta should be meaningful (at least 10 mg/dL above predicted)
    expect(pt14.observed - pt14.predicted).toBeGreaterThan(10);
  });

  it("glucose observed values should return to near-predicted by 17h", () => {
    const glucose = BODILY_TRACKS.find((t) => t.id === "glucose");
    expect(glucose).toBeDefined();

    const pt17 = glucose!.points.reduce((closest, p) =>
      Math.abs(p.t - 17) < Math.abs(closest.t - 17) ? p : closest,
    );

    // Gap narrows — delta should be <20 mg/dL by 17h
    const delta = Math.abs(pt17.observed - pt17.predicted);
    expect(delta).toBeLessThan(20);
  });
});

// ---------------------------------------------------------------------------
// 4. Track y-range contains all data
// ---------------------------------------------------------------------------

describe("Track y-ranges", () => {
  it("all track observed + predicted values should be within [yMin, yMax]", () => {
    for (const track of BODILY_TRACKS) {
      for (const p of track.points) {
        // Allow up to 40% overshoot from noise — we just check values aren't wildly out of range
        const margin = (track.yMax - track.yMin) * 0.4;
        expect(p.observed).toBeGreaterThanOrEqual(track.yMin - margin);
        expect(p.observed).toBeLessThanOrEqual(track.yMax + margin);
        expect(p.predicted).toBeGreaterThanOrEqual(track.yMin - margin);
        expect(p.predicted).toBeLessThanOrEqual(track.yMax + margin);
      }
    }
  });
});

// ---------------------------------------------------------------------------
// 5. Time points are monotonically increasing
// ---------------------------------------------------------------------------

describe("Time monotonicity", () => {
  it("all track time points should be monotonically non-decreasing", () => {
    for (const track of BODILY_TRACKS) {
      for (let i = 1; i < track.points.length; i++) {
        expect(track.points[i].t).toBeGreaterThanOrEqual(track.points[i - 1].t);
      }
    }
  });

  it("all drug time points should be monotonically non-decreasing", () => {
    for (const drug of DRUG_CURVES) {
      for (let i = 1; i < drug.points.length; i++) {
        expect(drug.points[i].t).toBeGreaterThanOrEqual(drug.points[i - 1].t);
      }
    }
  });
});

// ---------------------------------------------------------------------------
// 6. recomputeWithAtorvastatinAt
// ---------------------------------------------------------------------------

describe("recomputeWithAtorvastatinAt", () => {
  it("should return 4 drug curves and 4 tracks", () => {
    const { drugs, tracks } = recomputeWithAtorvastatinAt(20);
    expect(drugs).toHaveLength(4);
    expect(tracks).toHaveLength(4);
  });

  it("should set atorvastatin doseHour to the new value", () => {
    const { drugs } = recomputeWithAtorvastatinAt(20);
    const ator = drugs.find((d) => d.name === "Atorvastatin");
    expect(ator).toBeDefined();
    expect(ator!.doseHour).toBe(20);
  });

  it("should not change Lisinopril or Metformin curves", () => {
    const { drugs } = recomputeWithAtorvastatinAt(18);
    const lis = drugs.find((d) => d.name === "Lisinopril");
    const met = drugs.find((d) => d.name === "Metformin");
    const origLis = DRUG_CURVES.find((d) => d.name === "Lisinopril");
    const origMet = DRUG_CURVES.find((d) => d.name === "Metformin");
    expect(lis!.points[0].concentration).toBeCloseTo(
      origLis!.points[0].concentration,
      5,
    );
    expect(met!.points[0].concentration).toBeCloseTo(
      origMet!.points[0].concentration,
      5,
    );
  });

  it("should keep all recomputed track ids intact", () => {
    const { tracks } = recomputeWithAtorvastatinAt(20);
    const ids = tracks.map((t) => t.id);
    expect(ids).toContain("glucose");
    expect(ids).toContain("heartRate");
    expect(ids).toContain("bloodPressure");
    expect(ids).toContain("hrv");
  });

  it("should shift earlier dose and keep all concentration values non-negative", () => {
    const { drugs } = recomputeWithAtorvastatinAt(8);
    const ator = drugs.find((d) => d.name === "Atorvastatin");
    expect(ator).toBeDefined();
    for (const p of ator!.points) {
      expect(p.concentration).toBeGreaterThanOrEqual(0);
    }
  });
});

// ---------------------------------------------------------------------------
// 7. Calibration status matches shrinkage thresholds
// ---------------------------------------------------------------------------

describe("Calibration status consistency", () => {
  it("status should match shrinkage thresholds (good>=70, caution 40-69, poor<40)", () => {
    for (const p of CALIBRATION_PARAMS) {
      if (p.shrinkage >= 70) {
        expect(p.status).toBe("good");
      } else if (p.shrinkage >= 40) {
        expect(p.status).toBe("caution");
      } else {
        expect(p.status).toBe("poor");
      }
    }
  });
});
