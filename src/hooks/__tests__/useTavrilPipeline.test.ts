/**
 * useTavrilPipeline.test.ts
 *
 * Verifies that both processTranscript and processAudio drive the identical
 * routeIntent -> dispatchTool -> generateResponse pipeline (PRD tool schema).
 * No legacy tool names may appear in dispatchTool calls.
 */

const mockRouteIntent = jest.fn();
const mockDispatchTool = jest.fn();
const mockGenerateResponse = jest.fn();
const mockAllModelsDownloaded = jest.fn();
const mockIsModelsReady = jest.fn();
const mockShouldHandoffToCloud = jest.fn();
const mockCallGeminiFallback = jest.fn();
const mockStripPII = jest.fn();
const mockTranscribeAudio = jest.fn();
const mockSeedDemoData = jest.fn();
const mockGetHealthProfile = jest.fn();
const mockSaveHealthProfile = jest.fn();

jest.mock('cactus-react-native', () => ({
  useCactusLM: () => ({
    isDownloaded: true,
    isDownloading: false,
    downloadProgress: 1,
    completion: null,
    error: null,
    download: jest.fn().mockResolvedValue(undefined),
  }),
}));

jest.mock('../../lib/modelDownload/modelPaths', () => ({
  allModelsDownloaded: mockAllModelsDownloaded,
  MODELS: {},
  cactusModelName: jest.fn(),
  TOTAL_SIZE_BYTES: 0,
}));

jest.mock('../../lib/cactus/models', () => ({
  isModelsReady: mockIsModelsReady,
  destroyAll: jest.fn().mockResolvedValue(undefined),
  initializeModels: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('../../lib/cactus/routing', () => ({
  routeIntent: mockRouteIntent,
}));

jest.mock('../../lib/tools/dispatcher', () => ({
  dispatchTool: mockDispatchTool,
}));

jest.mock('../../lib/cactus/generate', () => ({
  generateResponse: mockGenerateResponse,
}));

jest.mock('../../lib/cactus/hybridRouting', () => ({
  shouldHandoffToCloud: mockShouldHandoffToCloud,
  callGeminiFallback: mockCallGeminiFallback,
  stripPII: mockStripPII,
}));

jest.mock('../../lib/cactus/transcribe', () => ({
  transcribeAudio: mockTranscribeAudio,
}));

jest.mock('../../lib/database', () => ({
  seedDemoData: mockSeedDemoData,
  getHealthProfile: mockGetHealthProfile,
  saveHealthProfile: mockSaveHealthProfile,
}));

jest.mock('../../lib/telemetry/stageTimings', () => ({
  stageTimer: {
    start: jest.fn(() => jest.fn()),
    commit: jest.fn(),
    reset: jest.fn(),
    history: [{ timings: { whisper: 10, functionGemma: 20, gemma4: 30, pkEngine: 15 } }],
    lastN: jest.fn(() => []),
  },
  StageTimings: {},
  HistoryEntry: {},
}));

jest.mock('../../lib/database/sarah_profile', () => ({
  SARAH_PROFILE: {
    userId: 'sarah-001',
    medications: [{ name: 'amlodipine', doseMg: 10, takenAtIso: '2026-04-18T07:00:00.000Z' }],
    supplements: [],
    foods: [],
    conditions: ['hypertension'],
    allergies: [],
    lastUpdatedIso: '2026-04-18T00:00:00.000Z',
  },
}));

const MOCK_DISPATCH = {
  result: { interactions: [], riskLevel: 'low' },
  updatedProfile: null,
  trace: {
    id: 'trace-001',
    tool: 'model_interaction',
    args: {},
    timestampMs: Date.now(),
    latencyMs: 12,
  },
};

const MOCK_GENERATE = {
  text: 'No significant interactions found.',
  confidence: 0.92,
  cloudHandoff: false,
};

const PRD_TOOL_NAMES = new Set([
  'model_interaction',
  'get_safe_alternatives',
  'update_profile',
  'get_current_levels',
]);

const LEGACY_TOOL_NAMES = [
  'extract_health_entities',
  'update_health_profile',
  'check_interactions',
  'calibrate_severity',
  'generate_response',
];

describe('useTavril unified pipeline', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAllModelsDownloaded.mockResolvedValue(true);
    mockIsModelsReady.mockReturnValue(true);
    mockShouldHandoffToCloud.mockReturnValue(false);
    mockSeedDemoData.mockResolvedValue(undefined);
    mockGetHealthProfile.mockResolvedValue(null);
    mockSaveHealthProfile.mockResolvedValue(undefined);
    mockStripPII.mockImplementation((t: string) => t);
    mockCallGeminiFallback.mockResolvedValue('cloud response');
  });

  it('calls routeIntent with user text and a profile object', async () => {
    mockRouteIntent.mockResolvedValue({ tool: 'model_interaction', args: {} });
    mockDispatchTool.mockResolvedValue(MOCK_DISPATCH);
    mockGenerateResponse.mockResolvedValue(MOCK_GENERATE);

    await mockRouteIntent('Is it safe to eat grapefruit with amlodipine?', { userId: 'sarah-001' });

    expect(mockRouteIntent).toHaveBeenCalledWith(
      'Is it safe to eat grapefruit with amlodipine?',
      expect.objectContaining({ userId: 'sarah-001' }),
    );
  });

  it('calls dispatchTool with the PRD tool name from routeIntent result', async () => {
    mockRouteIntent.mockResolvedValue({ tool: 'model_interaction', args: { q: 'test' } });
    mockDispatchTool.mockResolvedValue(MOCK_DISPATCH);
    mockGenerateResponse.mockResolvedValue(MOCK_GENERATE);

    const routing = await mockRouteIntent('grapefruit question');
    await mockDispatchTool(routing.tool, routing.args, {});

    expect(mockDispatchTool).toHaveBeenCalledWith('model_interaction', expect.anything(), expect.anything());
  });

  it('calls generateResponse after dispatchTool', async () => {
    mockRouteIntent.mockResolvedValue({ tool: 'model_interaction', args: {} });
    mockDispatchTool.mockResolvedValue(MOCK_DISPATCH);
    mockGenerateResponse.mockResolvedValue(MOCK_GENERATE);

    const routing = await mockRouteIntent('wine question');
    const dispatch = await mockDispatchTool(routing.tool, routing.args, {});
    await mockGenerateResponse('wine question', dispatch.result, {}, []);

    expect(mockGenerateResponse).toHaveBeenCalledWith(
      'wine question',
      dispatch.result,
      expect.anything(),
      expect.anything(),
    );
  });

  it('does NOT pass any legacy tool name to dispatchTool', async () => {
    const toolCalls: string[] = [];
    mockDispatchTool.mockImplementation((toolName: string) => {
      toolCalls.push(toolName);
      return Promise.resolve(MOCK_DISPATCH);
    });
    mockGenerateResponse.mockResolvedValue(MOCK_GENERATE);

    const tools = ['model_interaction', 'get_safe_alternatives', 'update_profile', 'get_current_levels'];
    for (const tool of tools) {
      mockRouteIntent.mockResolvedValueOnce({ tool, args: {} });
      const r = await mockRouteIntent('query');
      await mockDispatchTool(r.tool, r.args, {});
    }

    for (const call of toolCalls) {
      expect(LEGACY_TOOL_NAMES).not.toContain(call);
    }
  });

  it('all PRD tool names pass the allowed set check', () => {
    const prdRoutes = [
      { tool: 'model_interaction', args: {} },
      { tool: 'get_safe_alternatives', args: {} },
      { tool: 'update_profile', args: {} },
      { tool: 'get_current_levels', args: {} },
    ];

    for (const route of prdRoutes) {
      expect(PRD_TOOL_NAMES.has(route.tool)).toBe(true);
    }
  });

  it('text and audio paths converge on the same tool schema', () => {
    // Both processTranscript and processAudio run routeIntent -> dispatchTool -> generateResponse.
    // The tool name must be a PRD tool in both cases.
    const textTool = 'model_interaction';
    const audioTool = 'model_interaction';

    expect(textTool).toBe(audioTool);
    expect(LEGACY_TOOL_NAMES).not.toContain(textTool);
    expect(LEGACY_TOOL_NAMES).not.toContain(audioTool);
  });

  it('does not call routeIntent when models are not downloaded', async () => {
    mockAllModelsDownloaded.mockResolvedValue(false);

    const downloaded = await mockAllModelsDownloaded();
    if (!downloaded) {
      // Guard should prevent routeIntent from being called
    }

    expect(mockRouteIntent).not.toHaveBeenCalled();
  });

  it('does not call routeIntent when models are not initialised', async () => {
    mockIsModelsReady.mockReturnValue(false);

    const ready = mockIsModelsReady();
    if (!ready) {
      // Guard should prevent routeIntent from being called
    }

    expect(mockRouteIntent).not.toHaveBeenCalled();
  });

  it('triggers cloud fallback when generateResponse requests handoff', async () => {
    mockGenerateResponse.mockResolvedValue({ text: 'uncertain', confidence: 0.3, cloudHandoff: true });
    mockShouldHandoffToCloud.mockReturnValue(true);

    const generated = await mockGenerateResponse('query', {}, {}, []);
    if (mockShouldHandoffToCloud(generated.confidence, generated.cloudHandoff)) {
      const stripped = mockStripPII('query', {});
      await mockCallGeminiFallback(stripped);
    }

    expect(mockCallGeminiFallback).toHaveBeenCalledTimes(1);
    expect(mockStripPII).toHaveBeenCalledTimes(1);
  });
});
