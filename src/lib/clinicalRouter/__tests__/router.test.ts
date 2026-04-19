/**
 * Test suite: router.ts — ClinicalRouter decision graph.
 *
 * 15 scenarios hitting every decision branch in the graph.
 * Naming convention: "should <decision> when <condition>".
 */

import { ClinicalRouter } from "../router";
import { RouteDecision, makeContext, makeQuery } from "../types";

const localFn = (_prompt: string) => "local-response";
const cloudFn = (_prompt: string) => "cloud-response";

// ---------------------------------------------------------------------------
// Helper: build a router with predictable policy overrides via makeContext/makeQuery
// ---------------------------------------------------------------------------

function makeRouter() {
  return new ClinicalRouter();
}

// ---------------------------------------------------------------------------
// Hard gates
// ---------------------------------------------------------------------------

describe("ClinicalRouter — hard gates", () => {
  it("should route LOCAL when force_local override is set regardless of other signals", () => {
    const router = makeRouter();
    const q = makeQuery(
      "inclisiran interaction?",
      { drugs: ["inclisiran"] },
      "force_local",
    );
    const ctx = makeContext({ cloudConsent: true, networkState: "wifi" });
    expect(router.route(q, ctx)).toBe(RouteDecision.LOCAL);
  });

  it("should route LOCAL when network is offline", () => {
    const router = makeRouter();
    const q = makeQuery("what is the dose of metformin?");
    const ctx = makeContext({ networkState: "offline", cloudConsent: true });
    expect(router.route(q, ctx)).toBe(RouteDecision.LOCAL);
  });

  it("should route LOCAL when cloud consent is not granted", () => {
    const router = makeRouter();
    const q = makeQuery("inclisiran dosing for PCSK9 inhibition", {
      drugs: ["inclisiran"],
    });
    const ctx = makeContext({ cloudConsent: false, networkState: "wifi" });
    expect(router.route(q, ctx)).toBe(RouteDecision.LOCAL);
  });

  it("should route LOCAL when battery is critically low (<10%)", () => {
    const router = makeRouter();
    const q = makeQuery("inclisiran dosing", { drugs: ["inclisiran"] });
    const ctx = makeContext({
      batteryPercent: 5,
      cloudConsent: true,
      networkState: "wifi",
    });
    expect(router.route(q, ctx)).toBe(RouteDecision.LOCAL);
  });

  it("should route LOCAL for critical query with tight latency budget", () => {
    const router = makeRouter();
    const q = makeQuery("patient is having a seizure");
    const ctx = makeContext({
      cloudConsent: true,
      networkState: "wifi",
      latencyBudgetMs: 500,
    });
    expect(router.route(q, ctx)).toBe(RouteDecision.LOCAL);
  });

  it("should route REFUSE when PII density is extreme and local confidence is very low", () => {
    const router = makeRouter();
    // Craft a query with massive PII density by injecting custom policies.
    const highPIIRouter = new ClinicalRouter({
      policies: {
        criticality: () => 0.3,
        pii_density: () => 0.98,
        latency_pressure: () => 0.0,
        battery_network: () => 0.0,
        confidence: () => 0.1,
        novelty: () => 0.0,
        consent: () => 1.0,
      },
    });
    const q = makeQuery("any query");
    const ctx = makeContext({ cloudConsent: true });
    expect(highPIIRouter.route(q, ctx)).toBe(RouteDecision.REFUSE);
  });

  it("should route LOCAL when criticality is high and PII density is high", () => {
    const router = new ClinicalRouter({
      policies: {
        criticality: () => 0.95,
        pii_density: () => 0.7,
        latency_pressure: () => 0.0,
        battery_network: () => 0.0,
        confidence: () => 0.9,
        novelty: () => 0.3,
        consent: () => 1.0,
      },
    });
    const q = makeQuery("critical query with lots of PII");
    const ctx = makeContext({ cloudConsent: true, latencyBudgetMs: 5000 });
    expect(router.route(q, ctx)).toBe(RouteDecision.LOCAL);
  });

  it("should route LOCAL for any high-criticality query with generous latency", () => {
    const router = new ClinicalRouter({
      policies: {
        criticality: () => 0.95,
        pii_density: () => 0.1,
        latency_pressure: () => 0.0,
        battery_network: () => 0.0,
        confidence: () => 0.9,
        novelty: () => 0.1,
        consent: () => 1.0,
      },
    });
    const q = makeQuery("patient has chest pain");
    const ctx = makeContext({ cloudConsent: true, latencyBudgetMs: 5000 });
    expect(router.route(q, ctx)).toBe(RouteDecision.LOCAL);
  });
});

// ---------------------------------------------------------------------------
// Cloud paths
// ---------------------------------------------------------------------------

describe("ClinicalRouter — cloud routing paths", () => {
  it("should route CLOUD_WITH_PII_STRIP when novelty is high and PII is low", () => {
    const router = new ClinicalRouter({
      policies: {
        criticality: () => 0.1,
        pii_density: () => 0.1,
        latency_pressure: () => 0.0,
        battery_network: () => 0.0,
        confidence: () => 0.9,
        novelty: () => 0.8,
        consent: () => 1.0,
      },
    });
    const q = makeQuery("tell me about inclisiran clinical trials");
    const ctx = makeContext({ cloudConsent: true });
    expect(router.route(q, ctx)).toBe(RouteDecision.CLOUD_WITH_PII_STRIP);
  });

  it("should route CLOUD_WITH_PII_STRIP when local confidence is low and PII is low", () => {
    const router = new ClinicalRouter({
      policies: {
        criticality: () => 0.1,
        pii_density: () => 0.1,
        latency_pressure: () => 0.0,
        battery_network: () => 0.0,
        confidence: () => 0.3,
        novelty: () => 0.1,
        consent: () => 1.0,
      },
    });
    const q = makeQuery("what is the mechanism of action of rivaroxaban?");
    const ctx = makeContext({ cloudConsent: true });
    expect(router.route(q, ctx)).toBe(RouteDecision.CLOUD_WITH_PII_STRIP);
  });

  it("should route LOCAL_WITH_CLOUD_VERIFY when novelty is high but PII is also high", () => {
    const router = new ClinicalRouter({
      policies: {
        criticality: () => 0.1,
        pii_density: () => 0.8,
        latency_pressure: () => 0.0,
        battery_network: () => 0.0,
        confidence: () => 0.9,
        novelty: () => 0.8,
        consent: () => 1.0,
      },
    });
    const q = makeQuery("Sarah is asking about inclisiran");
    const ctx = makeContext({ cloudConsent: true });
    expect(router.route(q, ctx)).toBe(RouteDecision.LOCAL_WITH_CLOUD_VERIFY);
  });

  it("should route LOCAL as default when no strong cloud signal exists", () => {
    const router = new ClinicalRouter({
      policies: {
        criticality: () => 0.1,
        pii_density: () => 0.1,
        latency_pressure: () => 0.0,
        battery_network: () => 0.0,
        confidence: () => 0.9,
        novelty: () => 0.1,
        consent: () => 1.0,
      },
    });
    const q = makeQuery("what are common aspirin side effects?");
    const ctx = makeContext({ cloudConsent: true });
    expect(router.route(q, ctx)).toBe(RouteDecision.LOCAL);
  });
});

// ---------------------------------------------------------------------------
// complete() end-to-end
// ---------------------------------------------------------------------------

describe("ClinicalRouter.complete()", () => {
  it("should return safe fallback message on REFUSE without calling any fn", () => {
    const router = new ClinicalRouter({
      policies: {
        criticality: () => 0.3,
        pii_density: () => 0.98,
        latency_pressure: () => 0.0,
        battery_network: () => 0.0,
        confidence: () => 0.1,
        novelty: () => 0.0,
        consent: () => 1.0,
      },
    });
    const localCalled = jest.fn(() => "local");
    const cloudCalled = jest.fn(() => "cloud");
    const result = router.complete(
      makeQuery("query"),
      makeContext({ cloudConsent: true }),
      localCalled,
      cloudCalled,
    );
    expect(result.decision).toBe(RouteDecision.REFUSE);
    expect(result.response).toContain("licensed clinician");
    expect(localCalled).not.toHaveBeenCalled();
    expect(cloudCalled).not.toHaveBeenCalled();
  });

  it("should call local fn and not cloud fn on LOCAL decision", () => {
    const router = makeRouter();
    const local = jest.fn(() => "local-answer");
    const cloud = jest.fn(() => "cloud-answer");
    const q = makeQuery("aspirin dosage?");
    const ctx = makeContext({ cloudConsent: false });
    const result = router.complete(q, ctx, local, cloud);
    expect(result.decision).toBe(RouteDecision.LOCAL);
    expect(local).toHaveBeenCalledTimes(1);
    expect(cloud).not.toHaveBeenCalled();
    expect(result.cloudCalled).toBe(false);
  });

  it("should call cloud fn and repersonalize on CLOUD_WITH_PII_STRIP", () => {
    const router = new ClinicalRouter({
      policies: {
        criticality: () => 0.1,
        pii_density: () => 0.1,
        latency_pressure: () => 0.0,
        battery_network: () => 0.0,
        confidence: () => 0.9,
        novelty: () => 0.8,
        consent: () => 1.0,
      },
    });
    const local = jest.fn(() => "local");
    // Cloud returns response that includes stripped token — repersonalize should swap it back.
    const cloud = jest.fn(
      (_p: string) => "Here is info about the drug for PATIENT_1",
    );
    const q = makeQuery("Tell me about inclisiran for Sarah");
    const ctx = makeContext({ cloudConsent: true });
    const result = router.complete(q, ctx, local, cloud);
    expect(result.decision).toBe(RouteDecision.CLOUD_WITH_PII_STRIP);
    expect(result.cloudCalled).toBe(true);
    expect(local).not.toHaveBeenCalled();
    // "Sarah" should be restored from "PATIENT_1"
    expect(result.response).toContain("Sarah");
  });

  it("should downgrade CLOUD_WITH_PII_STRIP to LOCAL when no cloudFn is provided", () => {
    const router = new ClinicalRouter({
      policies: {
        criticality: () => 0.1,
        pii_density: () => 0.1,
        latency_pressure: () => 0.0,
        battery_network: () => 0.0,
        confidence: () => 0.9,
        novelty: () => 0.8,
        consent: () => 1.0,
      },
    });
    const local = jest.fn(() => "local-fallback");
    const result = router.complete(
      makeQuery("query"),
      makeContext({ cloudConsent: true }),
      local,
    );
    expect(result.decision).toBe(RouteDecision.LOCAL);
    expect(result.rationale).toContain("Downgraded to local");
    expect(local).toHaveBeenCalledTimes(1);
  });

  it("should record every decision in the audit log", () => {
    const router = makeRouter();
    const q = makeQuery("aspirin side effects?");
    const ctx = makeContext({ cloudConsent: false });
    router.complete(q, ctx, localFn, cloudFn);
    expect(router.audit.length).toBe(1);
  });

  it("should include latencyMs in RouteResult and it should be non-negative", () => {
    const router = makeRouter();
    const result = router.complete(
      makeQuery("generic query"),
      makeContext(),
      localFn,
    );
    expect(result.latencyMs).toBeGreaterThanOrEqual(0);
  });
});

// ---------------------------------------------------------------------------
// explain()
// ---------------------------------------------------------------------------

describe("ClinicalRouter.explain()", () => {
  it("should return decision, scores dict, and rationale string", () => {
    const router = makeRouter();
    const explanation = router.explain(
      makeQuery("aspirin dosage?"),
      makeContext(),
    );
    expect(explanation).toHaveProperty("decision");
    expect(explanation).toHaveProperty("scores");
    expect(explanation).toHaveProperty("rationale");
    expect(typeof explanation.scores["criticality"]).toBe("number");
    expect(typeof explanation.rationale).toBe("string");
  });
});
