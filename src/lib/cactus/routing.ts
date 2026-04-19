/**
 * Fast intent routing via FunctionGemma-270M.
 *
 * FunctionGemma is used as a ~50 ms first-pass classifier that decides
 * WHICH of the 4 PK tools to call.  It runs before Gemma 4 E2B, saving
 * the larger model for response generation only.
 *
 * Cactus Bug #509: no multi-tool calls in a single cactus_complete.
 * We therefore send one tool at a time and accept the first function_call.
 *
 * Tool parameter schemas must be strings + enums only (no nested objects)
 * so FunctionGemma-270M can parse them reliably at int8 quantization.
 */

import { getFunctionGemma } from './models';
import type { ToolName, HealthProfile } from '../../types/pk';
import type { CactusLMTool } from 'cactus-react-native';

// ---------------------------------------------------------------------------
// Simplified flat tool schemas for FunctionGemma (no nested objects).
// The full schemas live in src/lib/tools/schemas.ts for Gemma 4 E2B.
// ---------------------------------------------------------------------------

const ROUTING_TOOLS: CactusLMTool[] = [
  {
    name: 'model_interaction',
    description:
      'Model pharmacokinetic interaction between a new substance and the user current medications. Use when the user asks about taking something new or whether a drug is safe.',
    parameters: {
      type: 'object',
      properties: {
        substance: {
          type: 'string',
          description: 'Name of the drug, supplement, or food to check',
        },
        substance_type: {
          type: 'string',
          description: 'One of: medication, supplement, food',
        },
        dose: {
          type: 'string',
          description: 'Dosage if mentioned e.g. 400mg',
        },
      },
      required: ['substance', 'substance_type'],
    },
  },
  {
    name: 'get_safe_alternatives',
    description:
      'Find safe alternative medications given a flagged substance and the user profile. Use when the user asks for alternatives or when a dangerous interaction is found.',
    parameters: {
      type: 'object',
      properties: {
        flagged_substance: {
          type: 'string',
          description: 'The substance that has a dangerous interaction',
        },
        purpose: {
          type: 'string',
          description: 'What the user needs it for e.g. headache',
        },
      },
      required: ['flagged_substance', 'purpose'],
    },
  },
  {
    name: 'update_profile',
    description:
      'Add or remove a substance from the user health profile. Use when the user says they started or stopped taking something.',
    parameters: {
      type: 'object',
      properties: {
        substance: {
          type: 'string',
          description: 'Name of the substance',
        },
        action: {
          type: 'string',
          description: 'One of: add, remove',
        },
        dose: {
          type: 'string',
          description: 'Dosage if mentioned',
        },
        time_taken: {
          type: 'string',
          description: 'When it was taken e.g. 8am today',
        },
      },
      required: ['substance', 'action'],
    },
  },
  {
    name: 'get_current_levels',
    description:
      'Get estimated current plasma concentration levels for all active medications. Use when the user asks about their current medication levels or timing.',
    parameters: {
      type: 'object',
      properties: {
        dummy: {
          type: 'string',
          description: 'Unused — pass empty string',
        },
      },
      required: [],
    },
  },
];

// ---------------------------------------------------------------------------
// Result type
// ---------------------------------------------------------------------------

export interface RoutingResult {
  tool: ToolName;
  args: Record<string, string>;
  confidence: number;
}

// ---------------------------------------------------------------------------
// Fallback heuristic (used when FunctionGemma produces no function_call)
// ---------------------------------------------------------------------------

const INTERACTION_KEYWORDS = [
  'take',
  'taking',
  'safe',
  'interact',
  'ibuprofen',
  'aspirin',
  'tylenol',
  'advil',
  'acetaminophen',
  'can i',
  'should i',
  'ok to',
];

const ALTERNATIVES_KEYWORDS = [
  'alternative',
  'instead',
  'other option',
  'instead of',
  'replace',
];

const UPDATE_KEYWORDS = [
  'started',
  'stopped',
  'no longer',
  'added',
  'removed',
  'now taking',
];

const LEVELS_KEYWORDS = [
  'level',
  'concentration',
  'how much',
  'current',
  'active',
  'in my system',
];

function heuristicRoute(userText: string): RoutingResult {
  const lower = userText.toLowerCase();

  if (LEVELS_KEYWORDS.some((k) => lower.includes(k))) {
    return { tool: 'get_current_levels', args: {}, confidence: 0.55 };
  }
  if (UPDATE_KEYWORDS.some((k) => lower.includes(k))) {
    // Best-effort substance extraction
    return {
      tool: 'update_profile',
      args: { substance: '', action: 'add' },
      confidence: 0.5,
    };
  }
  if (ALTERNATIVES_KEYWORDS.some((k) => lower.includes(k))) {
    return {
      tool: 'get_safe_alternatives',
      args: { flagged_substance: '', purpose: '' },
      confidence: 0.5,
    };
  }
  // Default: interaction check
  return {
    tool: 'model_interaction',
    args: { substance: '', substance_type: 'medication' },
    confidence: INTERACTION_KEYWORDS.some((k) => lower.includes(k))
      ? 0.65
      : 0.45,
  };
}

// ---------------------------------------------------------------------------
// Main routing function
// ---------------------------------------------------------------------------

/**
 * Uses FunctionGemma-270M to classify the user's intent and select
 * one of the 4 PK tools to call.
 *
 * Falls back to a keyword heuristic if the model produces no function call,
 * ensuring the pipeline never stalls.
 *
 * @param userText      The transcribed user utterance.
 * @param healthProfile The user's current health profile (used in system prompt).
 */
export async function routeIntent(
  userText: string,
  healthProfile: HealthProfile
): Promise<RoutingResult> {
  const model = getFunctionGemma();

  const medicationNames = [
    ...healthProfile.medications.map((m) => m.name),
    ...healthProfile.supplements.map((s) => s.name),
  ].join(', ');

  const systemPrompt =
    `You are a medical tool router. The user has the following active medications: ${medicationNames || 'none'}. ` +
    `Select the correct tool based on what the user is asking about. ` +
    `Only call ONE tool. Do not generate a text response — only call a tool.`;

  const result = await model.complete({
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userText },
    ],
    tools: ROUTING_TOOLS,
    options: {
      maxTokens: 256,
      temperature: 0.1,
      forceTools: true,
    },
  });

  const calls = result.functionCalls ?? [];

  if (calls.length === 0) {
    // No tool call produced — fall back to heuristic
    return heuristicRoute(userText);
  }

  // Defensive: an empty slot or non-object call is a model mis-decode, not a
  // valid routing signal. Fall back to heuristic rather than crashing on a
  // null-deref of `call.name`.
  const call = calls[0];
  if (!call || typeof call !== 'object' || typeof call.name !== 'string') {
    return heuristicRoute(userText);
  }

  // Guard: FunctionGemma may return an unrecognised tool name. Fall back to
  // the keyword heuristic rather than propagating an invalid ToolName.
  const VALID_TOOL_NAMES: ReadonlySet<ToolName> = new Set([
    'model_interaction',
    'get_safe_alternatives',
    'update_profile',
    'get_current_levels',
  ]);
  if (!VALID_TOOL_NAMES.has(call.name as ToolName)) {
    return heuristicRoute(userText);
  }

  // Flatten args to string values for type safety downstream. Guard the
  // arguments object: models have been observed returning `arguments: null`
  // or non-object payloads under int8 quantization pressure.
  const rawArgs =
    call.arguments && typeof call.arguments === 'object'
      ? (call.arguments as Record<string, unknown>)
      : {};
  const flatArgs: Record<string, string> = {};
  for (const [k, v] of Object.entries(rawArgs)) {
    if (v === null || v === undefined) {
      flatArgs[k] = '';
    } else if (typeof v === 'object') {
      // Nested objects are explicitly not supported by this router (Cactus
      // Bug #509). Serialize so downstream code never receives "[object Object]".
      try {
        flatArgs[k] = JSON.stringify(v);
      } catch {
        flatArgs[k] = '';
      }
    } else {
      flatArgs[k] = String(v);
    }
  }

  const toolName = call.name as ToolName;
  // Clamp confidence to the valid [0, 1] range — some Cactus builds have
  // been seen returning confidence>1 on very short prompts.
  const rawConf = result.confidence ?? 0.8;
  const confidence = Math.max(0, Math.min(1, rawConf));

  return { tool: toolName, args: flatArgs, confidence };
}
