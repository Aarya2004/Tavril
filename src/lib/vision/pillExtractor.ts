/**
 * pillExtractor.ts
 * ----------------
 * Sends a base64-encoded pill-bottle image to Gemma 4 via Cactus and
 * returns a structured extraction result. Pure business logic — no React,
 * no native deps. Fully testable in Node/Jest.
 *
 * Flow:
 *  1. Call extractPillInfo(base64, completeFunc)
 *  2. Cactus runs multimodal inference with a structured prompt
 *  3. Parse JSON from response; if invalid, try regex fallback
 *  4. Return ExtractionResult (found) or ExtractionFailure (not found / error)
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface ExtractedLabel {
  drug: string;
  dose_mg: number;
  frequency: string;
}

export type ExtractionSuccess = {
  ok: true;
  label: ExtractedLabel;
  /** Raw model response — kept for debugging. */
  rawResponse: string;
  /** 'json' = clean parse, 'regex' = fallback extraction. */
  parseMethod: "json" | "regex";
};

export type ExtractionFailure = {
  ok: false;
  reason: "model_error" | "parse_failed" | "no_label_detected";
  rawResponse: string;
};

export type ExtractionResult = ExtractionSuccess | ExtractionFailure;

/**
 * Minimal signature required from the Cactus `complete` function.
 * Matches `useCactusLM().complete` from cactus-react-native.
 */
export type CactusCompleteFunc = (params: {
  messages: Array<{
    role: "user" | "assistant" | "system";
    content?: string;
    images?: string[];
  }>;
  options?: {
    temperature?: number;
    maxTokens?: number;
  };
}) => Promise<{ success: boolean; response: string }>;

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const VISION_PROMPT =
  "Extract medication name and dose from this label. " +
  "Return JSON only — no prose, no markdown fences, no commentary: " +
  '{"drug": "<generic name>", "dose_mg": <number>, "frequency": "<string>"}';

const MAX_DOSE_MG = 10_000;

// ---------------------------------------------------------------------------
// JSON parse attempt
// ---------------------------------------------------------------------------

export function tryParseJSON(text: string): ExtractedLabel | null {
  // Strip markdown code fences if present
  const cleaned = text
    .replace(/```json\s*/gi, "")
    .replace(/```\s*/g, "")
    .trim();

  // Find the first {...} block
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) return null;

  try {
    const parsed: unknown = JSON.parse(cleaned.slice(start, end + 1));
    if (
      parsed !== null &&
      typeof parsed === "object" &&
      "drug" in parsed &&
      "dose_mg" in parsed &&
      "frequency" in parsed
    ) {
      const obj = parsed as Record<string, unknown>;
      const drug = typeof obj["drug"] === "string" ? obj["drug"].trim() : null;
      const rawDose = obj["dose_mg"];
      const dose_mg =
        typeof rawDose === "number"
          ? rawDose
          : typeof rawDose === "string"
            ? parseFloat(rawDose)
            : NaN;
      const frequency =
        typeof obj["frequency"] === "string" ? obj["frequency"].trim() : "";

      if (drug && drug.length > 0 && isFinite(dose_mg) && dose_mg > 0) {
        return { drug, dose_mg, frequency };
      }
    }
  } catch {
    // fall through to regex
  }
  return null;
}

// ---------------------------------------------------------------------------
// Regex fallback
// ---------------------------------------------------------------------------

export function tryRegexExtract(text: string): ExtractedLabel | null {
  // Drug name: look for quoted string after "drug":
  const drugMatch = text.match(/"drug"\s*:\s*"([^"]+)"/i);
  // Dose: look for number after "dose_mg":
  const doseMatch = text.match(/"dose_mg"\s*:\s*([0-9]+(?:\.[0-9]+)?)/i);
  // Frequency: look for quoted string after "frequency":
  const freqMatch = text.match(/"frequency"\s*:\s*"([^"]+)"/i);

  if (!drugMatch || !doseMatch) return null;

  const drug = drugMatch[1]?.trim() ?? "";
  const dose_mg = parseFloat(doseMatch[1] ?? "");
  const frequency = freqMatch ? (freqMatch[1]?.trim() ?? "") : "as directed";

  if (drug.length === 0 || !isFinite(dose_mg) || dose_mg <= 0) return null;

  return { drug, dose_mg, frequency };
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

function validateLabel(label: ExtractedLabel): boolean {
  return (
    label.drug.length > 0 &&
    label.dose_mg > 0 &&
    label.dose_mg <= MAX_DOSE_MG &&
    label.frequency.length > 0
  );
}

// ---------------------------------------------------------------------------
// Main extractor
// ---------------------------------------------------------------------------

/**
 * Extract medication info from an image using Gemma 4 vision.
 *
 * @param imagePath    Absolute filesystem path to the image on device
 *                     (Cactus reads the file natively; base64 is not supported
 *                     because Cactus passes the string to CactusImage.resize
 *                     as a path).
 * @param complete     Cactus complete function — getGemma4().complete.
 * @returns            ExtractionResult — always resolves, never throws.
 */
export async function extractPillInfo(
  imagePath: string,
  complete: CactusCompleteFunc,
): Promise<ExtractionResult> {
  let rawResponse = "";

  try {
    const result = await complete({
      messages: [
        {
          role: "user",
          content: VISION_PROMPT,
          images: [imagePath],
        },
      ],
      options: {
        temperature: 0.1,
        maxTokens: 256,
      },
    });

    rawResponse = result.response ?? "";

    if (!result.success || rawResponse.trim().length === 0) {
      return {
        ok: false,
        reason: "model_error",
        rawResponse,
      };
    }

    // Attempt structured JSON parse first
    const jsonLabel = tryParseJSON(rawResponse);
    if (jsonLabel && validateLabel(jsonLabel)) {
      return {
        ok: true,
        label: jsonLabel,
        rawResponse,
        parseMethod: "json",
      };
    }

    // Regex fallback
    const regexLabel = tryRegexExtract(rawResponse);
    if (regexLabel && validateLabel(regexLabel)) {
      return {
        ok: true,
        label: regexLabel,
        rawResponse,
        parseMethod: "regex",
      };
    }

    return {
      ok: false,
      reason: "parse_failed",
      rawResponse,
    };
  } catch {
    return {
      ok: false,
      reason: "model_error",
      rawResponse,
    };
  }
}

// ---------------------------------------------------------------------------
// PK curve simulation (24-hour, 30-minute resolution)
// ---------------------------------------------------------------------------

export interface PKPoint {
  hourLabel: string;
  /** Plasma concentration as fraction of Cmax (0–1+). */
  concentration: number;
}

export interface PKCurve {
  drugName: string;
  doseMg: number;
  points: PKPoint[];
  /** Time of peak concentration in hours. */
  tmaxHours: number;
  /** Concentration half-life in hours. */
  halfLifeHours: number;
}

/**
 * Simulate a 24-hour 1-compartment oral PK curve using the Bateman equation.
 * Returns 48 points (every 30 min) normalised to Cmax = 1.0.
 *
 * C(t) = F·D/V · ka/(ka-ke) · (e^{-ke·t} - e^{-ka·t})
 * All we need is the shape — absolute C is normalised.
 */
export function simulatePKCurve(
  drugName: string,
  doseMg: number,
  halfLifeHours: number,
  tmaxHours: number,
): PKCurve {
  // Derive rate constants
  const ke = Math.LN2 / halfLifeHours;
  // ka from tmax: tmax = ln(ka/ke)/(ka-ke) — solve numerically via Newton
  const ka = estimateKa(ke, tmaxHours);

  const STEPS = 48; // 30-min resolution over 24h
  const rawPoints: number[] = [];

  for (let i = 0; i <= STEPS; i++) {
    const t = (i * 24) / STEPS;
    const c = batemanConc(t, ka, ke);
    rawPoints.push(c);
  }

  // Normalise to Cmax
  const cmax = Math.max(...rawPoints, 1e-12);
  const points: PKPoint[] = rawPoints.map((c, i) => {
    const t = (i * 24) / STEPS;
    const h = Math.floor(t);
    const m = Math.round((t - h) * 60);
    return {
      hourLabel: m === 0 ? `${h}h` : `${h}h${m}m`,
      concentration: c / cmax,
    };
  });

  return { drugName, doseMg, points, tmaxHours, halfLifeHours };
}

function batemanConc(t: number, ka: number, ke: number): number {
  if (t <= 0) return 0;
  if (Math.abs(ka - ke) < 1e-8) {
    return ka * t * Math.exp(-ke * t);
  }
  return (ka / (ka - ke)) * (Math.exp(-ke * t) - Math.exp(-ka * t));
}

/**
 * Estimate ka given ke and tmax via Newton's method.
 * Starts from a log-linear approximation.
 */
function estimateKa(ke: number, tmaxHours: number): number {
  if (tmaxHours <= 0) return ke * 10;

  // Initial guess: ka >> ke → tmax ≈ ln(ka/ke)/(ka-ke)
  let ka = ke + Math.LN2 / tmaxHours;

  // 10 Newton iterations — converges in 2-3
  for (let iter = 0; iter < 10; iter++) {
    if (Math.abs(ka - ke) < 1e-10) break;
    // f(ka) = ln(ka/ke) / (ka - ke) - tmax
    const lnRatio = Math.log(ka / ke);
    const diff = ka - ke;
    const fVal = lnRatio / diff - tmaxHours;
    // f'(ka) = (1/ka - ln(ka/ke)/diff) / diff
    const fPrime = (1 / ka - lnRatio / diff) / diff;
    if (Math.abs(fPrime) < 1e-14) break;
    const kaNew = ka - fVal / fPrime;
    if (kaNew <= ke + 1e-8) break; // must stay > ke
    if (Math.abs(kaNew - ka) < 1e-10) break;
    ka = kaNew;
  }

  return Math.max(ka, ke + 0.001);
}
