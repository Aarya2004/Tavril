/**
 * Tests for FunctionGemma-based intent routing in routing.ts.
 *
 * The CactusLM instance is mocked so no native module or network is needed.
 * Tests verify that:
 *   - Tool names returned by the model are passed through correctly.
 *   - A heuristic fallback is used when the model returns no function call.
 *   - The correct tool is selected for different user intents.
 */

import type { HealthProfile } from '../../../types/pk';

// ---------------------------------------------------------------------------
// Mock cactus model manager BEFORE importing routing.ts
// ---------------------------------------------------------------------------

const mockComplete = jest.fn();

jest.mock('../models', () => ({
  getFunctionGemma: () => ({ complete: mockComplete }),
}));

// Import after mock is registered
import { routeIntent } from '../routing';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const DEMO_PROFILE: HealthProfile = {
  userId: 'demo-user-001',
  patient: { name: 'John Smith', age: 65 },
  medications: [
    {
      name: 'lisinopril',
      substanceType: 'medication',
      doseMg: 10,
      takenAtIso: '2026-04-18T08:00:00Z',
    },
    {
      name: 'atorvastatin',
      substanceType: 'medication',
      doseMg: 20,
      takenAtIso: '2026-04-18T08:00:00Z',
    },
  ],
  supplements: [],
  foods: [],
  conditions: [],
  allergies: [],
  lastUpdatedIso: '2026-04-18T08:00:00Z',
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function mockModelResponse(
  toolName: string,
  args: Record<string, string>,
  confidence = 0.9
) {
  mockComplete.mockResolvedValueOnce({
    success: true,
    response: '',
    functionCalls: [{ name: toolName, arguments: args }],
    confidence,
    timeToFirstTokenMs: 48,
    totalTimeMs: 55,
    prefillTokens: 10,
    prefillTps: 500,
    decodeTokens: 5,
    decodeTps: 200,
    totalTokens: 15,
  });
}

function mockModelNoToolCall() {
  mockComplete.mockResolvedValueOnce({
    success: true,
    response: "I'm not sure which tool to call.",
    functionCalls: [],
    confidence: 0.4,
    timeToFirstTokenMs: 50,
    totalTimeMs: 58,
    prefillTokens: 10,
    prefillTps: 500,
    decodeTokens: 5,
    decodeTps: 200,
    totalTokens: 15,
  });
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('routeIntent — model dispatches correctly', () => {
  beforeEach(() => {
    mockComplete.mockReset();
  });

  it('returns model_interaction when model calls that tool', async () => {
    mockModelResponse('model_interaction', {
      substance: 'ibuprofen',
      substance_type: 'medication',
    });

    const result = await routeIntent(
      'Can I take ibuprofen for a headache?',
      DEMO_PROFILE
    );

    expect(result.tool).toBe('model_interaction');
    expect(result.args.substance).toBe('ibuprofen');
    expect(result.args.substance_type).toBe('medication');
    expect(result.confidence).toBeGreaterThan(0.5);
  });

  it('returns get_safe_alternatives when model calls that tool', async () => {
    mockModelResponse('get_safe_alternatives', {
      flagged_substance: 'ibuprofen',
      purpose: 'headache',
    });

    const result = await routeIntent(
      'What can I take instead of ibuprofen?',
      DEMO_PROFILE
    );

    expect(result.tool).toBe('get_safe_alternatives');
    expect(result.args.flagged_substance).toBe('ibuprofen');
    expect(result.args.purpose).toBe('headache');
  });

  it('returns update_profile when model calls that tool', async () => {
    mockModelResponse('update_profile', {
      substance: 'sertraline',
      action: 'add',
      dose: '50mg',
    });

    const result = await routeIntent(
      'I just started taking sertraline 50mg.',
      DEMO_PROFILE
    );

    expect(result.tool).toBe('update_profile');
    expect(result.args.substance).toBe('sertraline');
    expect(result.args.action).toBe('add');
  });

  it('returns get_current_levels when model calls that tool', async () => {
    mockModelResponse('get_current_levels', {});

    const result = await routeIntent(
      'What are my current medication levels?',
      DEMO_PROFILE
    );

    expect(result.tool).toBe('get_current_levels');
  });

  it('converts non-string argument values to strings', async () => {
    // Simulate model returning a number — should be coerced to string
    mockComplete.mockResolvedValueOnce({
      success: true,
      response: '',
      functionCalls: [
        {
          name: 'model_interaction',
          arguments: { substance: 'ibuprofen', substance_type: 'medication', dose: 400 },
        },
      ],
      confidence: 0.88,
      timeToFirstTokenMs: 45,
      totalTimeMs: 52,
      prefillTokens: 10,
      prefillTps: 500,
      decodeTokens: 5,
      decodeTps: 200,
      totalTokens: 15,
    });

    const result = await routeIntent('Take 400mg ibuprofen?', DEMO_PROFILE);

    expect(typeof result.args.dose).toBe('string');
    expect(result.args.dose).toBe('400');
  });
});

// ---------------------------------------------------------------------------
// Heuristic fallback
// ---------------------------------------------------------------------------

describe('routeIntent — heuristic fallback when model returns no tool call', () => {
  beforeEach(() => {
    mockComplete.mockReset();
  });

  it('defaults to model_interaction when query mentions "can I take"', async () => {
    mockModelNoToolCall();
    const result = await routeIntent('Can I take aspirin?', DEMO_PROFILE);
    expect(result.tool).toBe('model_interaction');
  });

  it('routes to get_current_levels when query mentions "level"', async () => {
    mockModelNoToolCall();
    const result = await routeIntent(
      'What are my current levels right now?',
      DEMO_PROFILE
    );
    expect(result.tool).toBe('get_current_levels');
  });

  it('routes to update_profile when query mentions "started"', async () => {
    mockModelNoToolCall();
    const result = await routeIntent(
      'I started taking warfarin yesterday.',
      DEMO_PROFILE
    );
    expect(result.tool).toBe('update_profile');
  });

  it('routes to get_safe_alternatives when query mentions "alternative"', async () => {
    mockModelNoToolCall();
    const result = await routeIntent(
      'Is there an alternative to this medication?',
      DEMO_PROFILE
    );
    expect(result.tool).toBe('get_safe_alternatives');
  });

  it('returns a confidence value below 0.7 on heuristic fallback', async () => {
    mockModelNoToolCall();
    const result = await routeIntent('Can I take aspirin?', DEMO_PROFILE);
    // Heuristic confidence should be below model-level confidence
    expect(result.confidence).toBeLessThan(0.7);
  });
});

// ---------------------------------------------------------------------------
// Model call arguments
// ---------------------------------------------------------------------------

describe('routeIntent — model receives correct context', () => {
  beforeEach(() => {
    mockComplete.mockReset();
  });

  it('includes medication names in the system prompt', async () => {
    mockModelResponse('model_interaction', { substance: 'ibuprofen', substance_type: 'medication' });

    await routeIntent('Is ibuprofen safe?', DEMO_PROFILE);

    const callArgs = mockComplete.mock.calls[0]![0];
    const systemMessage = callArgs.messages.find(
      (m: { role: string }) => m.role === 'system'
    );

    expect(systemMessage?.content).toContain('lisinopril');
    expect(systemMessage?.content).toContain('atorvastatin');
  });

  it('passes forceTools: true to make the model always call a tool', async () => {
    mockModelResponse('model_interaction', { substance: 'ibuprofen', substance_type: 'medication' });

    await routeIntent('ibuprofen?', DEMO_PROFILE);

    const callArgs = mockComplete.mock.calls[0]![0];
    expect(callArgs.options?.forceTools).toBe(true);
  });

  it('uses a low temperature for deterministic routing', async () => {
    mockModelResponse('model_interaction', { substance: 'ibuprofen', substance_type: 'medication' });

    await routeIntent('ibuprofen?', DEMO_PROFILE);

    const callArgs = mockComplete.mock.calls[0]![0];
    expect(callArgs.options?.temperature).toBeLessThanOrEqual(0.2);
  });
});

// ---------------------------------------------------------------------------
// Hardening — defensive handling of malformed function_calls payloads
// ---------------------------------------------------------------------------

describe('routeIntent — defensive decoding', () => {
  beforeEach(() => {
    mockComplete.mockReset();
  });

  it('falls back to heuristic when the model returns an unknown tool name', async () => {
    mockComplete.mockResolvedValueOnce({
      success: true,
      response: '',
      functionCalls: [
        { name: 'hallucinated_tool', arguments: { foo: 'bar' } },
      ],
      confidence: 0.9,
    });

    const result = await routeIntent('Can I take ibuprofen?', DEMO_PROFILE);
    // Heuristic picks model_interaction for "take" / "can i"
    expect(result.tool).toBe('model_interaction');
    // And heuristic confidence is below model-level
    expect(result.confidence).toBeLessThan(0.7);
  });

  it('falls back to heuristic when call.name is not a string', async () => {
    mockComplete.mockResolvedValueOnce({
      success: true,
      response: '',
      // Cast through unknown so TS lets us feed a malformed shape
      functionCalls: [{ name: 42 as unknown as string, arguments: {} }],
      confidence: 0.9,
    });

    const result = await routeIntent('Can I take ibuprofen?', DEMO_PROFILE);
    expect(result.tool).toBeDefined();
  });

  it('falls back to heuristic when functionCalls contains a null slot', async () => {
    mockComplete.mockResolvedValueOnce({
      success: true,
      response: '',
      functionCalls: [null],
      confidence: 0.9,
    });

    const result = await routeIntent('What are my levels?', DEMO_PROFILE);
    expect(result.tool).toBe('get_current_levels');
  });

  it('tolerates a null arguments payload without crashing', async () => {
    mockComplete.mockResolvedValueOnce({
      success: true,
      response: '',
      functionCalls: [{ name: 'get_current_levels', arguments: null }],
      confidence: 0.9,
    });

    const result = await routeIntent('levels?', DEMO_PROFILE);
    expect(result.tool).toBe('get_current_levels');
    expect(result.args).toEqual({});
  });

  it('serializes nested-object args rather than producing "[object Object]"', async () => {
    mockComplete.mockResolvedValueOnce({
      success: true,
      response: '',
      functionCalls: [
        {
          name: 'model_interaction',
          arguments: {
            substance: 'ibuprofen',
            substance_type: 'medication',
            // A misbehaving quantized model might return a nested object
            dose: { amount: 400, unit: 'mg' },
          },
        },
      ],
      confidence: 0.9,
    });

    const result = await routeIntent('ibuprofen 400mg?', DEMO_PROFILE);
    expect(result.tool).toBe('model_interaction');
    // Dose must remain a string and must NOT be "[object Object]"
    expect(typeof result.args.dose).toBe('string');
    expect(result.args.dose).not.toBe('[object Object]');
    // JSON.stringify preserves both fields for downstream inspection
    expect(result.args.dose).toContain('400');
  });

  it('clamps out-of-range confidence to [0, 1]', async () => {
    mockComplete.mockResolvedValueOnce({
      success: true,
      response: '',
      functionCalls: [
        { name: 'get_current_levels', arguments: {} },
      ],
      // Pathological upstream value
      confidence: 1.7,
    });

    const result = await routeIntent('levels?', DEMO_PROFILE);
    expect(result.confidence).toBeLessThanOrEqual(1);
    expect(result.confidence).toBeGreaterThanOrEqual(0);
  });

  it('coerces null/undefined arg values to empty strings', async () => {
    mockComplete.mockResolvedValueOnce({
      success: true,
      response: '',
      functionCalls: [
        {
          name: 'model_interaction',
          arguments: {
            substance: 'ibuprofen',
            substance_type: 'medication',
            dose: null,
          },
        },
      ],
      confidence: 0.9,
    });

    const result = await routeIntent('ibuprofen?', DEMO_PROFILE);
    expect(result.args.dose).toBe('');
    expect(result.args.substance).toBe('ibuprofen');
  });
});

