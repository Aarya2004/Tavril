/**
 * Hybrid on-device / cloud routing logic.
 *
 * When Gemma 4 E2B signals low confidence or requests a cloud handoff,
 * the query is PII-stripped and forwarded to Gemini as a fallback.
 *
 * IMPORTANT: stripPII provides best-effort anonymization by replacing
 * known profile data (name, medications, supplements, doses, times).
 * It does NOT guarantee removal of all PII — newly mentioned drugs not
 * in the profile, ages, conditions, or other identifying details may
 * still pass through. For production use, add more comprehensive
 * pattern matching or human review.
 */

import type { HealthProfile } from '../../types/pk';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const CONFIDENCE_THRESHOLD = 0.6;

// ---------------------------------------------------------------------------
// Routing decision
// ---------------------------------------------------------------------------

/**
 * Returns true when the query should be escalated to the cloud fallback.
 * Both the model confidence AND an explicit cloud_handoff flag are checked.
 */
export function shouldHandoffToCloud(
  confidence: number,
  cloudHandoff: boolean
): boolean {
  return cloudHandoff || confidence < CONFIDENCE_THRESHOLD;
}

// ---------------------------------------------------------------------------
// PII stripping
// ---------------------------------------------------------------------------

/**
 * Best-effort PII replacement for anonymizing queries before cloud fallback.
 *
 * Replaces:
 *   - Patient name          → [PATIENT]
 *   - Medication names      → [DRUG_A], [DRUG_B], …
 *   - Supplement names      → [SUPP_A], [SUPP_B], …
 *   - Dose values           → [DOSE]
 *   - Time expressions      → [TIME]
 *   - Age patterns          → [AGE]
 *
 * NOTE: This is NOT comprehensive. Newly mentioned drugs, conditions,
 * or other identifying details not in the profile will pass through.
 */
export function stripPII(text: string, profile: HealthProfile): string {
  let result = text;

  // Patient name
  if (profile.patient.name) {
    const namePattern = new RegExp(
      profile.patient.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
      'gi'
    );
    result = result.replace(namePattern, '[PATIENT]');
  }

  // Medication names
  const allMeds = profile.medications.map((m) => m.name);
  allMeds.forEach((name, idx) => {
    if (!name) return;
    const label = `[DRUG_${String.fromCharCode(65 + idx)}]`;
    const pattern = new RegExp(
      name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
      'gi'
    );
    result = result.replace(pattern, label);
  });

  // Supplement names
  const allSupps = profile.supplements.map((s) => s.name);
  allSupps.forEach((name, idx) => {
    if (!name) return;
    const label = `[SUPP_${String.fromCharCode(65 + idx)}]`;
    const pattern = new RegExp(
      name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
      'gi'
    );
    result = result.replace(pattern, label);
  });

  // Dose values — e.g. "10mg", "400 mg", "81 mg"
  result = result.replace(/\b\d+(\.\d+)?\s*mg\b/gi, '[DOSE]');

  // Time expressions — e.g. "8am", "8:30pm", "this morning", "at noon"
  result = result.replace(
    /\b\d{1,2}(:\d{2})?\s*(am|pm)\b/gi,
    '[TIME]'
  );
  result = result.replace(
    /\b(this morning|this evening|this afternoon|yesterday|today|tonight|at noon|at midnight)\b/gi,
    '[TIME]'
  );

  // Age patterns — e.g. "62 years old", "I'm 62", "age 62"
  result = result.replace(/\b\d{1,3}\s*(years?\s*old|yo)\b/gi, '[AGE]');
  result = result.replace(/\bage\s*\d{1,3}\b/gi, '[AGE]');
  result = result.replace(/\bI'?m\s+\d{1,3}\b/gi, "I'm [AGE]");

  return result;
}

// ---------------------------------------------------------------------------
// Gemini cloud fallback
// ---------------------------------------------------------------------------

const GEMINI_CANNED_RESPONSE =
  "I'm unable to reach the cloud service right now. Please consult your pharmacist or prescriber for guidance on this question.";

/**
 * Sends an anonymised query to the Gemini API and returns the response text.
 *
 * Requires EXPO_PUBLIC_GEMINI_API_KEY to be set. If the key is absent or the
 * request fails, a canned safe-fallback message is returned instead.
 *
 * @param anonymizedQuery  PII-stripped query produced by stripPII().
 */
export async function callGeminiFallback(
  anonymizedQuery: string
): Promise<string> {
  const apiKey = process.env.EXPO_PUBLIC_GEMINI_API_KEY;

  if (!apiKey) {
    // Key not configured — return canned response rather than crashing
    if (__DEV__) {
      // eslint-disable-next-line no-console
      console.warn(
        '[Tavril] EXPO_PUBLIC_GEMINI_API_KEY is not set. ' +
          'Cloud fallback is disabled. Returning canned response.'
      );
    }
    return GEMINI_CANNED_RESPONSE;
  }

  const endpoint =
    `https://generativelanguage.googleapis.com/v1beta/models/` +
    `gemini-2.0-flash:generateContent?key=${apiKey}`;

  const body = {
    contents: [
      {
        parts: [
          {
            text:
              'You are a medication safety assistant. Answer the following anonymised ' +
              'patient query concisely and accurately. Do not speculate about the ' +
              "actual drug names — they have been replaced with placeholders.\n\n" +
              anonymizedQuery,
          },
        ],
      },
    ],
    generationConfig: {
      maxOutputTokens: 512,
      temperature: 0.2,
    },
  };

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      if (__DEV__) {
        // eslint-disable-next-line no-console
        console.warn(
          `[Tavril] Gemini API returned ${response.status}. Using canned response.`
        );
      }
      return GEMINI_CANNED_RESPONSE;
    }

    const json = (await response.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    };

    const text =
      json.candidates?.[0]?.content?.parts?.[0]?.text?.trim();

    if (!text) {
      return GEMINI_CANNED_RESPONSE;
    }

    return text;
  } catch (err) {
    if (__DEV__) {
      // eslint-disable-next-line no-console
      console.warn('[Tavril] Gemini API call failed:', err);
    }
    return GEMINI_CANNED_RESPONSE;
  }
}
