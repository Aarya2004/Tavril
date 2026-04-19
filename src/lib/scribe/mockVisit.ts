/**
 * Mock doctor visit transcript for hackathon demo.
 *
 * Demo scenario: Maya (38F) on sertraline 50mg for depression.
 * Doctor prescribes tramadol 50mg BID for back pain.
 * Tavril detects serotonin syndrome risk, surfaces codeine as safe alternative.
 *
 * FUTURE HOOK: Replace MOCK_TRANSCRIPT with live Whisper streaming.
 * See: src/lib/scribe/whisperStream.ts (not yet implemented)
 * Suggested API: WebSocket → Deepgram / AssemblyAI real-time
 * with on-device VAD (voice activity detection) for pocket-mode silence filtering.
 */

export const MOCK_TRANSCRIPT = `Doctor: Hi Maya. How's the back pain today?
Maya: Still bothering me, especially mornings.
Doctor: Let's try tramadol 50mg twice daily for 7 days. Come back in two weeks.
Maya: OK thanks.`;

export const MOCK_VISIT_DURATION_SECONDS = 187;
