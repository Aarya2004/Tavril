/**
 * Gemma 4 E2B response generation.
 *
 * Takes the user utterance, the resolved tool result, the health profile,
 * and the conversation history, then produces a natural-language spoken
 * response.
 *
 * Vision: if imagePaths are supplied (e.g. pill bottle photos), they are
 * attached to the user message so Gemma 4's vision encoder can read labels.
 *
 * Health profile is front-loaded in the system prompt (first ~2 000 tokens)
 * per PRD constraint — retrieval accuracy degrades at depth.
 */

import { getGemma4 } from './models';
import type {
  HealthProfile,
  ConversationTurn,
} from '../../types/pk';
import type { CactusLMMessage } from 'cactus-react-native';

// ---------------------------------------------------------------------------
// Result type
// ---------------------------------------------------------------------------

export interface GenerateResult {
  text: string;
  /** Model self-reported confidence (0.0 – 1.0). Falls back to 1.0. */
  confidence: number;
  /** True when the model requested a cloud handoff. */
  cloudHandoff: boolean;
  latencyMs: number;
}

// ---------------------------------------------------------------------------
// System prompt builder — health profile in first 2 000 tokens
// ---------------------------------------------------------------------------

function buildSystemPrompt(profile: HealthProfile): string {
  const meds = profile.medications
    .map(
      (m) =>
        `- ${m.name} ${m.doseMg}mg (taken ${m.takenAtIso})`
    )
    .join('\n');

  const supplements = profile.supplements
    .map((s) => `- ${s.name} ${s.doseMg}mg`)
    .join('\n');

  const foods = profile.foods.length
    ? profile.foods.join(', ')
    : 'none mentioned';

  const conditions = profile.conditions.length
    ? profile.conditions.join(', ')
    : 'none';

  const allergies = profile.allergies.length
    ? profile.allergies.join(', ')
    : 'none';

  return `You are Tavril, a friendly and precise medication safety assistant. \
You run entirely on-device — no data leaves this phone.

PATIENT PROFILE (${profile.patient.name}, age ${profile.patient.age}):
Medications:
${meds || '  none'}

Supplements:
${supplements || '  none'}

Foods with known interactions: ${foods}
Conditions: ${conditions}
Allergies: ${allergies}

RULES:
1. Keep your response concise and conversational — it will be spoken aloud via TTS.
2. Lead with the safety conclusion, then explain the mechanism briefly.
3. If a dangerous interaction exists, state it clearly without minimising it.
4. Always end with a concrete recommendation or next step.
5. Never invent drug interaction data — only use the tool results provided.
6. You are NOT a doctor. Always advise the user to consult their prescriber for final decisions.`;
}

// ---------------------------------------------------------------------------
// Conversation history adapter
// ---------------------------------------------------------------------------

function historyToMessages(
  history: ConversationTurn[]
): CactusLMMessage[] {
  // Only include the last 8 turns to stay within context window on E2B
  return history
    .slice(-8)
    .filter((turn) => turn.role === 'user' || turn.role === 'assistant')
    .map((turn) => ({
      role: turn.role as 'user' | 'assistant',
      content: turn.content,
    }));
}

// ---------------------------------------------------------------------------
// Main generation function
// ---------------------------------------------------------------------------

/**
 * Generates a spoken-language response using Gemma 4 E2B.
 *
 * @param userText     Transcribed user utterance.
 * @param toolResult   Result from the dispatched PK tool (JSON-serialisable).
 * @param profile      User health profile (front-loaded into system prompt).
 * @param history      Prior conversation turns (last 8 used for context).
 * @param imagePaths   Optional vision inputs — pill bottle photos etc.
 */
export async function generateResponse(
  userText: string,
  toolResult: unknown,
  profile: HealthProfile,
  history: ConversationTurn[],
  imagePaths?: string[]
): Promise<GenerateResult> {
  const model = getGemma4();
  const start = Date.now();

  const systemPrompt = buildSystemPrompt(profile);
  const priorMessages = historyToMessages(history);

  // Construct the user turn — attach tool result context and optional images
  const toolResultJson =
    toolResult != null
      ? `\n\n[Tool result]\n${JSON.stringify(toolResult, null, 2)}`
      : '';

  const userMessage: CactusLMMessage = {
    role: 'user',
    content: userText + toolResultJson,
    ...(imagePaths && imagePaths.length > 0 ? { images: imagePaths } : {}),
  };

  const messages: CactusLMMessage[] = [
    { role: 'system', content: systemPrompt },
    ...priorMessages,
    userMessage,
  ];

  const result = await model.complete({
    messages,
    options: {
      maxTokens: 512,
      temperature: 0.3,
    },
  });

  const latencyMs = Date.now() - start;

  if (!result.success) {
    return {
      text: "I'm having trouble generating a response right now. Please try again.",
      confidence: 0,
      cloudHandoff: false,
      latencyMs,
    };
  }

  // Guard: result.response may be undefined even when success is true if the
  // model produces an empty completion. Default to the safe fallback message.
  const responseText = typeof result.response === 'string' && result.response.trim().length > 0
    ? result.response.trim()
    : "I'm having trouble generating a response right now. Please try again.";

  return {
    text: responseText,
    confidence: result.confidence ?? 1.0,
    cloudHandoff: result.cloudHandoff ?? false,
    latencyMs,
  };
}
