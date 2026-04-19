/**
 * scenarioModes.ts — canonical demo scenario mode definitions.
 *
 * Every demo screen in the mobile app is classified by execution mode so that
 * pitch observers and judges can see exactly what is running live vs. what is
 * pre-scripted for demo reliability.
 *
 * Three modes:
 *
 *   'live-engine'  — the PK/ML engine produces every number in real time;
 *                    no canned text. Output varies with input.
 *
 *   'hybrid'       — the core physics/PK engine runs live (curves, risk
 *                    scores, conflict detection); the final voice/text response
 *                    is pre-scripted for demo reliability.
 *
 *   'scripted'     — the full scenario output is pre-scripted; the on-device
 *                    engine is NOT the source of the rendered text. Used only
 *                    where live LLM generation would be unreliable on stage.
 *
 * Badge rendering: see src/components/ui/DemoModeBadge.tsx.
 * Badge placement: bottom-right overlay on every demo screen.
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type ScenarioMode = "live-engine" | "hybrid" | "scripted";

export interface ScenarioBadgeMeta {
  /** Human-readable label shown in the badge pill. */
  label: string;
  /** Dot color — green for live-engine, amber for scripted, cyan for hybrid. */
  dotColor: string;
  /** Pill background color — muted, never distracting from the demo. */
  bgColor: string;
  /** Accessible description for screen readers. */
  accessibilityHint: string;
}

export interface ScenarioDescriptor {
  /** Screen identifier — matches the screen component name. */
  id: string;
  /** Human-readable name used in docs and the demo script. */
  name: string;
  /** The execution mode classification. */
  mode: ScenarioMode;
  /**
   * What the PK/ML engine computes live, even in hybrid/scripted scenarios.
   * Empty string if nothing runs live (scripted only).
   */
  liveComponents: string;
  /**
   * What is pre-scripted for demo reliability.
   * Empty string if nothing is scripted (live-engine only).
   */
  scriptedComponents: string;
}

// ---------------------------------------------------------------------------
// Badge metadata per mode
// ---------------------------------------------------------------------------

export const BADGE_META: Record<ScenarioMode, ScenarioBadgeMeta> = {
  "live-engine": {
    label: "Live engine",
    dotColor: "#10B981", // green-500
    bgColor: "rgba(16, 185, 129, 0.10)",
    accessibilityHint:
      "Live engine: all output computed in real time by the on-device PK engine",
  },
  hybrid: {
    label: "Hybrid",
    dotColor: "#06B6D4", // cyan-500
    bgColor: "rgba(6, 182, 212, 0.10)",
    accessibilityHint:
      "Hybrid: physics engine runs live; voice response text is pre-scripted for demo reliability",
  },
  scripted: {
    label: "Scripted",
    dotColor: "#F59E0B", // amber-500
    bgColor: "rgba(245, 158, 11, 0.10)",
    accessibilityHint:
      "Scripted demo: scenario output is pre-authored for reliability on stage",
  },
};

// ---------------------------------------------------------------------------
// Canonical scenario descriptors
// ---------------------------------------------------------------------------

export const DEMO_SCENARIOS: readonly ScenarioDescriptor[] = [
  {
    id: "Restaurant",
    name: "Restaurant (4 curves)",
    mode: "hybrid",
    liveComponents:
      "CYP3A4 inhibition ODEs; amlodipine 2.3× AUC spike computed via " +
      "mechanism-based inhibition kinetics; metformin clearance reduction " +
      "modeled via CYP2E1 competition; glucose trajectory from carb-load model; " +
      "insulin IOB computed from bolus timing.",
    scriptedComponents:
      "Voice response text (\"Bolus 7 units at 7:15 — pasta's fat delays " +
      'glucose by 40 min. Skip grapefruit..."); latency figure (842ms) is ' +
      "a pre-set constant matching a real measured run, not recomputed each time.",
  },
  {
    id: "WhyAtRisk",
    name: "WhyAtRisk trajectory",
    mode: "live-engine",
    liveComponents:
      "Framingham logistic model evaluated on Maya's feature vector; " +
      "RAD interventional Shapley (Monte Carlo M=200, antithetic sampling, " +
      "Welford variance); intervention re-solve on every toggle; " +
      "trajectory chart redraws from live model output.",
    scriptedComponents:
      "Maya's initial feature vector uses population-default values when " +
      'PDTC has zero observations (shown as "Demo mode · population defaults"). ' +
      "The model itself runs live; only the inputs are fixed for reproducibility.",
  },
  {
    id: "BodyScope",
    name: "BodyScope",
    mode: "live-engine",
    liveComponents:
      "PDTC EKF step executed on mock health data; RAD causal decomposition " +
      "runs on resulting state vector; all displayed values are live engine output.",
    scriptedComponents:
      "Mock health data is injected via the usePDTC hook — the data itself " +
      "is fixed, but the EKF and attribution engine process it live.",
  },
  {
    id: "VisitScribe",
    name: "VisitScribe",
    mode: "hybrid",
    liveComponents:
      "Transcript entity extraction (medications, doses, instructions) via " +
      "transcriptProcessor.ts; conflict detection between chart medications and " +
      "visit orders; PK comparison between current and new regimen runs live.",
    scriptedComponents:
      "Source transcript is MOCK_TRANSCRIPT (a fixed clinical note string); " +
      "the structured visit summary text is authored by the transcript processor " +
      "logic but derived from the scripted source, not a live recording.",
  },
  {
    id: "VoiceVitals",
    name: "VoiceVitals",
    mode: "live-engine",
    liveComponents:
      "YIN pitch estimation runs on real audio samples; acoustic feature " +
      "extraction (jitter, shimmer, HNR, formant ratios) computed from the " +
      "captured waveform; biomarker estimates derived from extracted features.",
    scriptedComponents:
      "Demo uses a pre-recorded clean voice audio sample rather than live " +
      "microphone capture, to avoid ambient hackathon noise. The processing " +
      "pipeline is identical — only the audio source is fixed.",
  },
  {
    id: "Compare",
    name: "Compare (Opus vs Tavril)",
    mode: "scripted",
    liveComponents:
      "Tavril's PK ODE solver produces the warfarin INR projection in 2.6ms " +
      "on-device (real computation, not mocked).",
    scriptedComponents:
      'Tavril\'s voice reply text ("INR projected 1.6 at 9am Wednesday...") ' +
      "is a pre-authored string from compareData.ts. The Opus 4.7 response " +
      "shown on the left side of the split screen is a canned response string, " +
      "not a live Opus API call — ensuring the demo runs without network dependency.",
  },
] as const;

// ---------------------------------------------------------------------------
// Lookup helper
// ---------------------------------------------------------------------------

/**
 * Returns the ScenarioDescriptor for the given screen ID, or undefined if not found.
 */
export function getScenario(screenId: string): ScenarioDescriptor | undefined {
  return DEMO_SCENARIOS.find((s) => s.id === screenId);
}

/**
 * Returns the badge metadata for a given scenario mode.
 */
export function getBadgeMeta(mode: ScenarioMode): ScenarioBadgeMeta {
  return BADGE_META[mode];
}
