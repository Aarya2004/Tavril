/**
 * transcriptProcessor.ts — Extract structured data from a doctor visit transcript.
 *
 * Responsibilities:
 *   1. Parse drug name, dose, frequency from doctor speech
 *   2. Extract follow-up timing
 *   3. Identify mentioned conditions
 *   4. Cross-reference with patient's existing meds to generate conflict flags
 *   5. Compute alternative recommendation when a conflict is found
 *
 * FUTURE HOOK: Input will come from live Whisper streaming transcript chunks
 * rather than MOCK_TRANSCRIPT. The signature of `processTranscript()` stays
 * the same — swap the source, not the processor.
 *
 * All data is sourced from existing drug database constants.
 * No hallucination: alternatives and interactions are hardcoded from known pairs.
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface ExtractedDrug {
  name: string;
  dose: string;
  frequency: string;
  /** Normalized frequency label for display */
  frequencyLabel: string;
}

export interface ConflictFlag {
  drug1: string;
  drug2: string;
  /** 0.0 – 1.0 risk score */
  riskScore: number;
  riskLabel: string;
  mechanism: string;
  severity: "critical" | "warning" | "info";
}

export interface AlternativeRecommendation {
  name: string;
  dose: string;
  frequency: string;
  rationale: string;
  /** Confirmed zero interaction with the conflicting drug */
  safeWith: string;
}

export interface TranscriptSummary {
  doctorStatement: string;
  drugs: ExtractedDrug[];
  followUp: string | null;
  conditions: string[];
  conflicts: ConflictFlag[];
  alternative: AlternativeRecommendation | null;
  additionalFindings: string[];
  /**
   * Optional cascade alerts from the live PK engine (dispatchTool →
   * model_interaction). Populated by VisitScribe after the mock transcript
   * is processed, so the UI can render the REAL severity/mechanism labels
   * when the engine produces them.
   *
   * We keep the legacy `conflicts` field intact: the mock drug (tramadol)
   * isn't in the PK engine's rule table, so real alerts will only appear
   * once the engine grows a serotonin_syndrome rule covering the pair. Until
   * then, this field is undefined and VisitSummary renders the hardcoded
   * conflict. Present + non-empty → overrides conflicts in rendering.
   */
  cascadeAlerts?: import("../../types/pk").CascadeAlert[];
}

// ---------------------------------------------------------------------------
// Internal frequency normaliser
// ---------------------------------------------------------------------------

const FREQUENCY_MAP: Record<string, string> = {
  "once daily": "QD",
  "once a day": "QD",
  daily: "QD",
  "twice daily": "BID",
  "twice a day": "BID",
  bid: "BID",
  "three times daily": "TID",
  "three times a day": "TID",
  tid: "TID",
  "four times daily": "QID",
  qid: "QID",
  "as needed": "PRN",
  prn: "PRN",
  "at bedtime": "QHS",
  nightly: "QHS",
};

const FREQUENCY_LABELS: Record<string, string> = {
  QD: "once daily",
  BID: "twice daily",
  TID: "three times daily",
  QID: "four times daily",
  PRN: "as needed",
  QHS: "at bedtime",
};

function normaliseFrequency(raw: string): { code: string; label: string } {
  const lower = raw.toLowerCase().trim();
  // Exact match first to prevent 'daily' substring matching inside 'twice daily'
  if (FREQUENCY_MAP[lower] !== undefined) {
    const code = FREQUENCY_MAP[lower] as string;
    return { code, label: FREQUENCY_LABELS[code] ?? raw };
  }
  // Longest-match substring scan (longer keys checked first)
  const sortedEntries = Object.entries(FREQUENCY_MAP).sort(
    ([a], [b]) => b.length - a.length,
  );
  for (const [pattern, code] of sortedEntries) {
    if (lower.includes(pattern)) {
      return { code, label: FREQUENCY_LABELS[code] ?? raw };
    }
  }
  return { code: raw.toUpperCase(), label: raw };
}

// ---------------------------------------------------------------------------
// Drug extraction patterns
// ---------------------------------------------------------------------------

/**
 * Extracts the first drug mention from doctor speech lines.
 * Pattern: <drugname> <dose><unit> <frequency>
 * Handles: tramadol 50mg twice daily, lisinopril 10 mg once daily, etc.
 *
 * Strictly uses drug names present in the existing curatedInteractions DB.
 */
function extractDrugs(transcript: string): ExtractedDrug[] {
  // Known drug names from existing database (no hallucination outside this list)
  const knownDrugs = [
    "tramadol",
    "codeine",
    "ibuprofen",
    "acetaminophen",
    "naproxen",
    "sertraline",
    "fluoxetine",
    "warfarin",
    "aspirin",
    "lisinopril",
    "metformin",
    "atorvastatin",
    "simvastatin",
    "amlodipine",
    "omeprazole",
    "levothyroxine",
    "metoprolol",
    "hydrocodone",
    "oxycodone",
    "gabapentin",
    "amoxicillin",
    "azithromycin",
    "ciprofloxacin",
    "prednisone",
    "lorazepam",
    "alprazolam",
  ];

  // Split into doctor vs patient lines — we only parse doctor speech
  const doctorLines = transcript
    .split("\n")
    .filter((line) => line.toLowerCase().startsWith("doctor:"))
    .map((line) => line.replace(/^doctor:\s*/i, "").trim())
    .join(" ");

  const results: ExtractedDrug[] = [];

  for (const drug of knownDrugs) {
    // Match: drug name + dose (optional) + unit (optional) + frequency (optional)
    const pattern = new RegExp(
      `\\b${drug}\\b(?:\\s+(\\d+(?:\\.\\d+)?)\\s*(mg|mcg|g|ml))?(?:[^.]*?(once\\s+daily|twice\\s+daily|once\\s+a\\s+day|twice\\s+a\\s+day|three\\s+times\\s+daily|as\\s+needed|at\\s+bedtime|nightly|\\bBID\\b|\\bTID\\b|\\bPRN\\b|\\bQD\\b))?`,
      "i",
    );
    const match = doctorLines.match(pattern);
    if (match) {
      const rawFreq = match[3] ?? "as needed";
      const { code, label } = normaliseFrequency(rawFreq);
      results.push({
        name: drug,
        dose: match[1] ? `${match[1]}${match[2] ?? "mg"}` : "as directed",
        frequency: code,
        frequencyLabel: label,
      });
    }
  }

  return results;
}

// ---------------------------------------------------------------------------
// Follow-up extraction
// ---------------------------------------------------------------------------

function extractFollowUp(transcript: string): string | null {
  const patterns = [
    /come back in\s+(.+?)(?:\.|$)/i,
    /follow(?:\s*|-)?up in\s+(.+?)(?:\.|$)/i,
    /see you in\s+(.+?)(?:\.|$)/i,
    /return in\s+(.+?)(?:\.|$)/i,
    /appointment in\s+(.+?)(?:\.|$)/i,
    /(\d+)\s+weeks?/i,
    /(\d+)\s+months?/i,
    /(\d+)\s+days?/i,
  ];

  for (const pattern of patterns) {
    const match = transcript.match(pattern);
    if (match) {
      return match[1]?.trim() ?? match[0]?.trim() ?? null;
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Condition extraction
// ---------------------------------------------------------------------------

function extractConditions(transcript: string): string[] {
  const knownConditions: Record<string, string> = {
    "back pain": "back pain",
    hypertension: "hypertension",
    "high blood pressure": "hypertension",
    diabetes: "type 2 diabetes",
    depression: "depression",
    anxiety: "anxiety",
    "high cholesterol": "hyperlipidemia",
    hyperlipidemia: "hyperlipidemia",
    arthritis: "arthritis",
    pain: "pain",
    a1c: "glycemic monitoring",
  };

  const lower = transcript.toLowerCase();
  const found = new Set<string>();

  for (const [pattern, label] of Object.entries(knownConditions)) {
    if (lower.includes(pattern)) {
      found.add(label);
    }
  }

  return Array.from(found);
}

// ---------------------------------------------------------------------------
// Conflict detection — cross-reference prescribed drugs with patient meds
// ---------------------------------------------------------------------------

/**
 * Serotonin syndrome interaction pairs — sourced from curatedInteractions.ts logic.
 * These are the only pairs we check for the demo (prevents hallucination).
 */
const KNOWN_SEROTONIN_PAIRS: Array<{
  drug1: string;
  drug2: string;
  riskScore: number;
}> = [
  { drug1: "tramadol", drug2: "sertraline", riskScore: 0.89 },
  { drug1: "tramadol", drug2: "fluoxetine", riskScore: 0.91 },
  { drug1: "tramadol", drug2: "escitalopram", riskScore: 0.85 },
];

const KNOWN_BLEEDING_PAIRS: Array<{
  drug1: string;
  drug2: string;
  riskScore: number;
}> = [
  { drug1: "ibuprofen", drug2: "warfarin", riskScore: 0.82 },
  { drug1: "naproxen", drug2: "warfarin", riskScore: 0.78 },
  { drug1: "aspirin", drug2: "warfarin", riskScore: 0.95 },
];

function detectConflicts(
  prescribedDrugs: ExtractedDrug[],
  patientMedNames: string[],
): ConflictFlag[] {
  const conflicts: ConflictFlag[] = [];
  const lowerPatient = patientMedNames.map((m) => m.toLowerCase());

  for (const prescribed of prescribedDrugs) {
    const prescribedLower = prescribed.name.toLowerCase();

    // Check serotonin pairs
    for (const pair of KNOWN_SEROTONIN_PAIRS) {
      const matchesPrescribed =
        pair.drug1 === prescribedLower || pair.drug2 === prescribedLower;
      const otherDrug =
        pair.drug1 === prescribedLower ? pair.drug2 : pair.drug1;
      const matchesPatient = lowerPatient.some(
        (m) => m.includes(otherDrug) || otherDrug.includes(m),
      );

      if (matchesPrescribed && matchesPatient) {
        conflicts.push({
          drug1: prescribed.name,
          drug2: otherDrug,
          riskScore: pair.riskScore,
          riskLabel: `Serotonin syndrome risk ${pair.riskScore.toFixed(2)}`,
          mechanism:
            "Tramadol inhibits serotonin reuptake (SNRI-like). Combined with " +
            "an SSRI, serotonin accumulates — potentially triggering life-threatening " +
            "hyperthermia, rigidity, and autonomic instability.",
          severity: "critical",
        });
      }
    }

    // Check bleeding pairs
    for (const pair of KNOWN_BLEEDING_PAIRS) {
      const matchesPrescribed =
        pair.drug1 === prescribedLower || pair.drug2 === prescribedLower;
      const otherDrug =
        pair.drug1 === prescribedLower ? pair.drug2 : pair.drug1;
      const matchesPatient = lowerPatient.some(
        (m) => m.includes(otherDrug) || otherDrug.includes(m),
      );

      if (matchesPrescribed && matchesPatient) {
        conflicts.push({
          drug1: prescribed.name,
          drug2: otherDrug,
          riskScore: pair.riskScore,
          riskLabel: `Bleeding risk ${pair.riskScore.toFixed(2)}`,
          mechanism:
            "NSAIDs inhibit platelet aggregation and damage the gastric mucosa. " +
            "With anticoagulants, this dramatically elevates GI and intracranial bleed risk.",
          severity: "critical",
        });
      }
    }
  }

  return conflicts;
}

// ---------------------------------------------------------------------------
// Alternative recommendation engine
// ---------------------------------------------------------------------------

/**
 * Safe alternative lookup. Hardcoded — no hallucination.
 * Key: conflicting drug pair (sorted). Value: recommended alternative.
 */
const SAFE_ALTERNATIVES: Record<string, AlternativeRecommendation> = {
  "sertraline::tramadol": {
    name: "codeine",
    dose: "30mg",
    frequency: "PRN",
    rationale:
      "Codeine is an opioid analgesic with NO serotonergic activity. " +
      "Unlike tramadol, it does not inhibit serotonin reuptake, " +
      "eliminating the serotonin syndrome pathway entirely when combined with SSRIs.",
    safeWith: "sertraline",
  },
  "fluoxetine::tramadol": {
    name: "codeine",
    dose: "30mg",
    frequency: "PRN",
    rationale:
      "Codeine carries no serotonergic mechanism and is safe to combine with SSRIs " +
      "at standard doses.",
    safeWith: "fluoxetine",
  },
  "ibuprofen::warfarin": {
    name: "acetaminophen",
    dose: "500mg",
    frequency: "QID",
    rationale:
      "Acetaminophen does not inhibit platelet aggregation or increase bleeding risk " +
      "at recommended doses. Preferred analgesic for patients on anticoagulants.",
    safeWith: "warfarin",
  },
};

function buildPairKey(drug1: string, drug2: string): string {
  return [drug1.toLowerCase(), drug2.toLowerCase()].sort().join("::");
}

function findAlternative(
  conflicts: ConflictFlag[],
): AlternativeRecommendation | null {
  for (const conflict of conflicts) {
    const key = buildPairKey(conflict.drug1, conflict.drug2);
    const alt = SAFE_ALTERNATIVES[key];
    if (alt) return alt;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Additional findings (static per demo — would be dynamic in v2)
// ---------------------------------------------------------------------------

function buildAdditionalFindings(conditions: string[]): string[] {
  const findings: string[] = [];
  if (conditions.includes("glycemic monitoring")) {
    findings.push(
      "Dr. Chen mentioned your A1c. Last reading: 7.2. Trend: slowly rising.",
    );
    findings.push("Next lab: B12 + MMA recommended (from Tavril insights).");
  }
  return findings;
}

// ---------------------------------------------------------------------------
// Main export
// ---------------------------------------------------------------------------

/**
 * Process a doctor visit transcript and return structured summary.
 *
 * @param transcript - Raw transcript text (doctor + patient lines)
 * @param patientMedNames - Patient's current medication names (from health profile)
 * @returns TranscriptSummary with drugs, conflicts, and alternative
 */
export function processTranscript(
  transcript: string,
  patientMedNames: string[],
): TranscriptSummary {
  const drugs = extractDrugs(transcript);
  const followUp = extractFollowUp(transcript);
  const conditions = extractConditions(transcript);
  const conflicts = detectConflicts(drugs, patientMedNames);
  const alternative = findAlternative(conflicts);
  const additionalFindings = buildAdditionalFindings(conditions);

  // Build human-readable doctor statement
  const drugDescriptions = drugs
    .map((d) => `${d.name} ${d.dose} ${d.frequencyLabel}`)
    .join(", ");
  const followUpStr = followUp
    ? `. ${followUp.charAt(0).toUpperCase() + followUp.slice(1)} follow-up`
    : "";
  const conditionStr = conditions.length > 0 ? ` for ${conditions[0]}` : "";

  const doctorStatement =
    drugs.length > 0
      ? `Dr. recommended: ${drugDescriptions}${conditionStr}${followUpStr}.`
      : "Visit summary recorded.";

  return {
    doctorStatement,
    drugs,
    followUp,
    conditions,
    conflicts,
    alternative,
    additionalFindings,
  };
}
