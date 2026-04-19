/**
 * useTavril — core React Native hook wiring the 3-model on-device pipeline.
 *
 * Pipeline per turn (Cactus Bug #509 — sequential single tool calls only):
 *   1. [STT]      Whisper-small  → transcribeAudio()
 *   2. [ROUTE]    FunctionGemma  → routeIntent()
 *   3. [TOOL]     PK tool dispatch → dispatchTool() (PRD tools)
 *   4. [GENERATE] Gemma 4 E2B   → generateResponse()
 *   5. [HYBRID]   shouldHandoffToCloud() → callGeminiFallback() if needed
 *
 * Both processTranscript(text) and processAudio(audioPath) drive the
 * identical routeIntent → dispatchTool → generateResponse pipeline.
 * The shared runDispatchAndGenerate() helper implements steps 3-5 once.
 *
 * Types from ../types (index) are kept for backward compat with Arav's UI.
 * New PK-specific shapes are imported from ../types/pk as needed.
 */

import { useState, useCallback, useRef, useEffect } from 'react';
import { useCactusLM } from 'cactus-react-native';

import { dispatchTool } from '../lib/tools/dispatcher';
import {
  saveHealthProfile,
  getHealthProfile,
  seedDemoData,
} from '../lib/database';
import { SARAH_PROFILE } from '../lib/database/sarah_profile';
import {
  stageTimer,
  StageTimings,
  HistoryEntry,
} from '../lib/telemetry/stageTimings';

// Legacy types (kept for compat — Arav's UI reads these)
import {
  HealthProfile,
  FunctionCall,
  ConversationTurn,
  RoutingDecision,
} from '../types';

// New PK types used by the pipeline internals
import type {
  LatencyBreakdown,
  HealthProfile as PKHealthProfile,
  ConversationTurn as PKConversationTurn,
  ToolName,
} from '../types/pk';

// Cactus pipeline modules
import {
  initializeModels,
  isModelsReady,
  destroyAll,
} from '../lib/cactus/models';
import { allModelsDownloaded } from '../lib/modelDownload/modelPaths';

// ---------------------------------------------------------------------------
// ModelReadyError — thrown when inference is attempted before weights are
// downloaded. The caller (App.tsx gate) should never let this happen, but
// we guard defensively so the error is descriptive rather than a native crash.
// ---------------------------------------------------------------------------
export class ModelReadyError extends Error {
  constructor() {
    super(
      'Model weights are not downloaded. Complete the model download flow before running inference.',
    );
    this.name = 'ModelReadyError';
  }
}

import { transcribeAudio } from '../lib/cactus/transcribe';
import { routeIntent } from '../lib/cactus/routing';
import { generateResponse } from '../lib/cactus/generate';
import {
  shouldHandoffToCloud,
  stripPII,
  callGeminiFallback,
} from '../lib/cactus/hybridRouting';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const MODEL_ID = 'gemma-4-e2b-it';
const DEMO_USER_ID = 'demo-user-001';

// ---------------------------------------------------------------------------
// Hook return shape
// ---------------------------------------------------------------------------

interface UseTavrilReturn {
  isReady: boolean;
  isDownloading: boolean;
  downloadProgress: number;
  isListening: boolean;
  isProcessing: boolean;
  isSpeaking: boolean;
  transcript: string;
  response: string;
  functionCalls: FunctionCall[];
  healthProfile: HealthProfile | null;
  routingDecision: RoutingDecision | null;
  /** Latency breakdown from the most recent turn. Null before first turn. */
  latencyBreakdown: LatencyBreakdown | null;
  /**
   * Kept for FunctionTrace UI compat. Always null — ClinicalRouter is retired
   * from the turn loop; routing is now handled by FunctionGemma (routeIntent).
   */
  clinicalRouteResult: null;
  error: string | null;
  /** Current query per-stage timings for LatencyBreakdown HUD. */
  stageTimings: StageTimings;
  /** Committed query history for LatencyBreakdown sparklines. */
  stageHistory: HistoryEntry[];
  startListening: () => Promise<void>;
  stopListening: () => Promise<void>;
  processTranscript: (text: string) => Promise<void>;
  /** Full pipeline from audio file path — transcribes then processes. */
  processAudio: (audioPath: string) => Promise<void>;
  initializeModel: () => Promise<void>;
}

// ---------------------------------------------------------------------------
// Adapter: legacy HealthProfile -> PKHealthProfile
// ---------------------------------------------------------------------------

function toLegacyHealthProfile(pkProfile: PKHealthProfile): HealthProfile {
  return {
    userId: pkProfile.userId,
    medications: pkProfile.medications.map((m) => ({
      name: m.name,
      dose: `${m.doseMg}mg`,
      frequency: undefined,
    })),
    supplements: pkProfile.supplements.map((s) => ({
      name: s.name,
      dose: `${s.doseMg}mg`,
    })),
    foods: pkProfile.foods.map((f) => ({
      name: f,
      frequency: 'daily' as const,
    })),
    conditions: pkProfile.conditions,
    allergies: pkProfile.allergies,
    lastUpdated: pkProfile.lastUpdatedIso,
  };
}

// ---------------------------------------------------------------------------
// runDispatchAndGenerate — steps 3-5 of the unified pipeline.
//
// Shared by both processTranscript and processAudio so the same PK logic
// executes regardless of how text enters the system.
// ---------------------------------------------------------------------------

interface DispatchAndGenerateResult {
  functionCall: FunctionCall;
  finalResponse: string;
  routeTarget: 'on-device' | 'cloud';
  routeReason: string;
  traceLatencyMs: number;
  genLatencyMs: number;
  updatedProfile: PKHealthProfile | null;
}

async function runDispatchAndGenerate(
  userText: string,
  pkProfile: PKHealthProfile,
  pkHistorySnapshot: PKConversationTurn[],
  pkProfileRefSetter: (p: PKHealthProfile) => void,
  profileRefSetter: (p: HealthProfile) => void,
  setFunctionCalls: (fn: (prev: FunctionCall[]) => FunctionCall[]) => void,
  setHealthProfile: (p: HealthProfile | null) => void,
  saveProfile: (p: HealthProfile) => Promise<void>,
  dispatchToolFn: typeof dispatchTool,
  routingResult: Awaited<ReturnType<typeof routeIntent>>,
): Promise<DispatchAndGenerateResult> {
  // Step 3 — PK tool dispatch (single call per Bug #509)
  const stopPkEngine = stageTimer.start('pkEngine');
  const {
    result: toolResult,
    updatedProfile,
    trace,
  } = await dispatchToolFn(
    routingResult.tool as ToolName,
    routingResult.args,
    pkProfile,
  );
  stopPkEngine();

  const functionCall: FunctionCall = {
    id: trace.id,
    name: trace.tool,
    args: trace.args,
    result: toolResult,
    timestamp: trace.timestampMs,
    duration: trace.latencyMs,
  };
  setFunctionCalls((prev: FunctionCall[]) => [...prev, functionCall]);

  if (updatedProfile) {
    pkProfileRefSetter(updatedProfile);
    const legacyUpdated = toLegacyHealthProfile(updatedProfile);
    profileRefSetter(legacyUpdated);
    await saveProfile(legacyUpdated);
    setHealthProfile(legacyUpdated);
  }

  // Step 4 — Generate response via Gemma 4 E2B
  const genStart = Date.now();
  const stopGemma4 = stageTimer.start('gemma4');
  const generated = await generateResponse(
    userText,
    toolResult,
    updatedProfile ?? pkProfile,
    pkHistorySnapshot,
  );
  stopGemma4();
  const genLatencyMs = Date.now() - genStart;

  let finalResponse = generated.text;
  let routeTarget: 'on-device' | 'cloud' = 'on-device';
  let routeReason = 'FunctionGemma routed on-device via Cactus';

  // Step 5 — Cloud handoff if confidence is low
  if (shouldHandoffToCloud(generated.confidence, generated.cloudHandoff)) {
    routeTarget = 'cloud';
    routeReason = generated.cloudHandoff
      ? 'Gemma 4 requested cloud handoff'
      : `Low confidence (${(generated.confidence * 100).toFixed(0)}%) — escalating to Gemini`;
    const anonymized = stripPII(userText, updatedProfile ?? pkProfile);
    finalResponse = await callGeminiFallback(anonymized);
  }

  return {
    functionCall,
    finalResponse,
    routeTarget,
    routeReason,
    traceLatencyMs: trace.latencyMs,
    genLatencyMs,
    updatedProfile: updatedProfile ?? null,
  };
}

// ---------------------------------------------------------------------------
// commitTimings — write stageTimer snapshot to HUD state.
// ---------------------------------------------------------------------------

function commitTimings(
  setStageTimings: (t: StageTimings) => void,
  setStageHistory: (h: HistoryEntry[]) => void,
): void {
  stageTimer.commit();
  setStageTimings(
    stageTimer.history[stageTimer.history.length - 1]?.timings ?? {
      whisper: 0,
      functionGemma: 0,
      gemma4: 0,
      pkEngine: 0,
    },
  );
  setStageHistory(stageTimer.lastN(3));
}

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

export function useTavril(): UseTavrilReturn {
  const [isReady, setIsReady] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isSpeaking] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [response, setResponse] = useState('');
  const [functionCalls, setFunctionCalls] = useState<FunctionCall[]>([]);
  const [healthProfile, setHealthProfile] = useState<HealthProfile | null>(null);
  const [routingDecision, setRoutingDecision] = useState<RoutingDecision | null>(null);
  const [latencyBreakdown, setLatencyBreakdown] = useState<LatencyBreakdown | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stageTimings, setStageTimings] = useState<StageTimings>({
    whisper: 0,
    functionGemma: 0,
    gemma4: 0,
    pkEngine: 0,
  });
  const [stageHistory, setStageHistory] = useState<HistoryEntry[]>([]);

  // clinicalRouteResult is always null — ClinicalRouter retired from turn loop.
  const clinicalRouteResult = null;

  const pkHistory = useRef<PKConversationTurn[]>([]);
  const profileRef = useRef<HealthProfile | null>(null);
  const pkProfileRef = useRef<PKHealthProfile | null>(null);

  // useCactusLM kept for isDownloading / downloadProgress state only.
  const cactus = useCactusLM({
    model: MODEL_ID,
    options: { quantization: 'int4' },
  });

  useEffect(() => {
    if (cactus.error) {
      setError(cactus.error);
    }
  }, [cactus.error]);

  // -------------------------------------------------------------------------
  // initializeModel
  // -------------------------------------------------------------------------

  const initializeModel = useCallback(async () => {
    try {
      setError(null);

      await seedDemoData();
      const profile = await getHealthProfile(DEMO_USER_ID);
      if (profile) {
        setHealthProfile(profile);
        profileRef.current = profile;
      }

      pkProfileRef.current = SARAH_PROFILE;
      if (!profileRef.current) {
        const legacy = toLegacyHealthProfile(SARAH_PROFILE);
        profileRef.current = legacy;
        setHealthProfile(legacy);
      }

      // Guard: model bytes must exist before model-manager init.
      const weightsPresent = await allModelsDownloaded();
      if (!weightsPresent) {
        throw new ModelReadyError();
      }

      // Initialize shared Cactus handles used by route/transcribe/generate.
      if (!isModelsReady()) {
        await initializeModels();
      }
      setIsReady(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to initialize');
    }
  }, []);

  // -------------------------------------------------------------------------
  // processTranscript — unified pipeline (same as processAudio, no STT stage)
  // -------------------------------------------------------------------------

  const processTranscript = useCallback(
    async (text: string) => {
      if (!text.trim()) return;

      // Guard: weights must be on-device before inference.
      const weightsPresent = await allModelsDownloaded();
      if (!weightsPresent) {
        setError(new ModelReadyError().message);
        return;
      }
      if (!isModelsReady()) {
        setError('Models not ready. Call initializeModel() before processing.');
        return;
      }

      setIsProcessing(true);
      setTranscript(text);
      const startTime = Date.now();

      try {
        const pkProfile = pkProfileRef.current ?? SARAH_PROFILE;

        // Step 2 — Route intent via FunctionGemma
        const stopFunctionGemma = stageTimer.start('functionGemma');
        const routing = await routeIntent(text, pkProfile);
        stopFunctionGemma();

        // Steps 3-5 — Dispatch + Generate (shared helper)
        const {
          finalResponse,
          routeTarget,
          routeReason,
          traceLatencyMs,
          genLatencyMs,
        } = await runDispatchAndGenerate(
          text,
          pkProfile,
          pkHistory.current,
          (p) => { pkProfileRef.current = p; },
          (p) => { profileRef.current = p; },
          setFunctionCalls,
          setHealthProfile,
          saveHealthProfile,
          dispatchTool,
          routing,
        );

        setResponse(finalResponse);
        setRoutingDecision({ target: routeTarget, reason: routeReason, latencyMs: 0 });

        commitTimings(setStageTimings, setStageHistory);

        pkHistory.current.push(
          { role: 'user', content: text, timestamp: Date.now() },
          { role: 'assistant', content: finalResponse, timestamp: Date.now() },
        );
        if (pkHistory.current.length > 20) {
          pkHistory.current = pkHistory.current.slice(-20);
        }

        const totalMs = Date.now() - startTime;
        setLatencyBreakdown({
          sttMs: 0,
          routingMs: 0,
          pkComputeMs: traceLatencyMs,
          responseGenMs: genLatencyMs,
          ttsMs: 0,
          totalMs,
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Processing failed');
        stageTimer.reset();
      } finally {
        setIsProcessing(false);
      }
    },
    [],
  );

  // -------------------------------------------------------------------------
  // processAudio — full pipeline from audio file path
  // -------------------------------------------------------------------------

  const processAudio = useCallback(
    async (audioPath: string) => {
      setIsProcessing(true);

      try {
        // Check both: weights downloaded AND Cactus instances initialised.
        const weightsPresent = await allModelsDownloaded();
        if (!weightsPresent) {
          throw new ModelReadyError();
        }
        if (!isModelsReady()) {
          throw new Error(
            'Models not ready. Call initializeModel() before processAudio().',
          );
        }

        // Step 1 — STT
        const stopWhisper = stageTimer.start('whisper');
        const { text, latencyMs: sttMs } = await transcribeAudio(audioPath);
        stopWhisper();

        if (!text.trim()) {
          setIsProcessing(false);
          return;
        }

        setTranscript(text);

        const pkProfile = pkProfileRef.current ?? SARAH_PROFILE;

        // Step 2 — Route intent via FunctionGemma
        const stopFunctionGemma = stageTimer.start('functionGemma');
        const routing = await routeIntent(text, pkProfile);
        stopFunctionGemma();

        // Steps 3-5 — Dispatch + Generate (shared helper)
        const {
          finalResponse,
          routeTarget,
          routeReason,
          traceLatencyMs,
        } = await runDispatchAndGenerate(
          text,
          pkProfile,
          pkHistory.current,
          (p) => { pkProfileRef.current = p; },
          (p) => { profileRef.current = p; },
          setFunctionCalls,
          setHealthProfile,
          saveHealthProfile,
          dispatchTool,
          routing,
        );

        setResponse(finalResponse);
        setRoutingDecision({
          target: routeTarget,
          reason: routeReason,
          latencyMs: sttMs,
        });

        commitTimings(setStageTimings, setStageHistory);

        pkHistory.current.push(
          { role: 'user', content: text, timestamp: Date.now() },
          { role: 'assistant', content: finalResponse, timestamp: Date.now() },
        );
        if (pkHistory.current.length > 20) {
          pkHistory.current = pkHistory.current.slice(-20);
        }

        setLatencyBreakdown({
          sttMs,
          routingMs: 0,
          pkComputeMs: traceLatencyMs,
          responseGenMs: 0,
          ttsMs: 0,
          totalMs: sttMs + traceLatencyMs,
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Audio processing failed');
        stageTimer.reset();
      } finally {
        setIsProcessing(false);
      }
    },
    [],
  );

  // -------------------------------------------------------------------------
  // Listening stubs (audio capture is owned by useAudioCapture.ts)
  // -------------------------------------------------------------------------

  const startListening = useCallback(async () => {
    setIsListening(true);
    setTranscript('');
  }, []);

  const stopListening = useCallback(async () => {
    setIsListening(false);
  }, []);

  // -------------------------------------------------------------------------
  // Cleanup on unmount
  // -------------------------------------------------------------------------

  // Intentionally NOT destroying models on unmount. The shared Cactus model
  // handles (getGemma4, etc.) are process-lifetime singletons — other screens
  // (Advocate, VisionDemo) use them concurrently. Destroying here on a hook
  // unmount (React Strict Mode double-invoke, hot reload, tab switch) wipes
  // Gemma 4's loaded weights — subsequent re-init can silently skip loading
  // the audio encoder head, causing `complete({ audio: [...] })` to fail
  // with an empty "Cactus complete failed:" error. Rely on app-backgrounding
  // handlers elsewhere for true teardown.
  useEffect(() => {
    return () => {
      // no-op
    };
  }, []);

  // -------------------------------------------------------------------------
  // Return
  // -------------------------------------------------------------------------

  return {
    isReady,
    isDownloading: cactus.isDownloading,
    downloadProgress: cactus.downloadProgress,
    isListening,
    isProcessing,
    isSpeaking,
    transcript,
    response,
    functionCalls,
    healthProfile,
    routingDecision,
    latencyBreakdown,
    clinicalRouteResult,
    error,
    stageTimings,
    stageHistory,
    startListening,
    stopListening,
    processTranscript,
    processAudio,
    initializeModel,
  };
}
