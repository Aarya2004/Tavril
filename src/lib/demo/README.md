# Demo Orchestration — Keynote Spine

This package is the narrative spine that lets Arav live-demo Tavril as a new
patient on Day 0 and advance through six scripted phases on stage.

## The six phases

| Phase         | Label   | What the audience sees                                    |
| ------------- | ------- | --------------------------------------------------------- |
| `new-patient` | Day 0   | Empty profile, population defaults, first-voice greeting  |
| `week-1`      | Week 1  | 7 observations, ~40% more personalised than baseline      |
| `week-3`      | Week 3  | 21 observations, first personal insight surfaces          |
| `month-3`     | Month 3 | 90 observations, twin visibly diverges from population    |
| `year-1`      | Year 1  | Longitudinal catches: B12 drift, A1c trend, cough resolve |
| `decade`      | Decade  | Ten-year view + lifespan-buyback visualisation            |

Every phase ships with:

- `HealthProfile` from `src/types/pk`
- `DemoPdtcSnapshot` (observation count, shrinkage per θ, calibration flag)
- Symptom log entries
- Voice-vitals trend points
- Scribe visit history (with any conflicts Tavril caught)
- `PhaseScenario` (title, voice line, hero visual token, insights list)

## Public API

```ts
import {
  DemoPhaseProvider,
  useDemoPhase,
  type DemoPhase,
  DEMO_PHASES,
  DEMO_PHASE_LABELS,
} from "@/lib/demo/demoPhase";

import { getProfileForPhase, PHASE_PROFILES } from "@/lib/demo/phaseProfiles";

import {
  getScenarioForPhase,
  PHASE_SCENARIOS,
} from "@/lib/demo/phaseScenarios";

import { PhaseScrubber, DemoBadge } from "@/components/demo";
import { NewPatientOnboarding } from "@/screens/NewPatientOnboarding";
```

## App.tsx wiring (for the integration-glue agent)

```tsx
import { DemoPhaseProvider, useDemoPhase } from "./src/lib/demo/demoPhase";
import { PhaseScrubber, DemoBadge } from "./src/components/demo";
import { NewPatientOnboarding } from "./src/screens/NewPatientOnboarding";

export default function App() {
  return (
    <DemoPhaseProvider initialPhase="new-patient">
      <AppShell />
    </DemoPhaseProvider>
  );
}

function AppShell() {
  const { phase } = useDemoPhase();

  if (phase === "new-patient") {
    // Full-screen takeover for the Day 0 story beat.
    return <NewPatientOnboarding onProfileUpdated={setProfile} />;
  }

  return (
    <SafeAreaView style={styles.fill}>
      {/* Top — presenter scrubber, dev-gated by default */}
      <PhaseScrubber />

      {/* Existing app content — scopes + scribe + restaurant */}
      <JourneyScreen />

      {/* Phase indicator overlay */}
      <DemoBadge />
    </SafeAreaView>
  );
}
```

## Per-screen consumption

Any screen can snap onto the phase-bound demo data by reading `useDemoPhase()`
and then asking `phaseProfiles` / `phaseScenarios` for the matching bundle.

```tsx
import { useDemoPhase } from "@/lib/demo/demoPhase";
import { getProfileForPhase } from "@/lib/demo/phaseProfiles";
import { getScenarioForPhase } from "@/lib/demo/phaseScenarios";

export function BodyScope() {
  const { phase } = useDemoPhase();
  const { profile, pdtc } = getProfileForPhase(phase);
  const scenario = getScenarioForPhase(phase);

  // Feed `profile` to the PK engine, `pdtc.nObservations` to the calibration
  // panel, and `scenario.voiceLine` to the speak() pipeline if desired.
}
```

### What to read from the bundle

- **BodyScope** → `profile.medications`, `pdtc.shrinkage`, `pdtc.nObservations`
- **WhyAtRisk** → `scenario.insights`, `symptoms`
- **VoiceVitals** → `voiceVitals[]`
- **VisitScribe** → `scribeHistory[]`
- **Restaurant** → `profile.foods`, `profile.medications`

## Presenter controls

`PhaseScrubber` exposes:

- Tap a pill → `setPhase(p)` fires.
- Keyboard `→` / `←` (dev only, web or simulator) → advance / regress.
- Keyboard `0` (dev only) → jump back to Day 0.
- Long-press subtitle → reset.

Every interaction fires a haptic. The scrubber is intentionally muted so it
doesn't compete with the content on stage.

## Determinism

- All timestamps derive from `DEMO_NOW_ISO` (`2026-04-18T14:00:00Z`).
- No `Math.random()` anywhere in the bundle.
- PHASE_PROFILES and PHASE_SCENARIOS are frozen — consumers are read-only.
- The PDTC snapshots are pre-baked per phase (the real `PDTC` class is not
  needed for the demo path). The integration-glue agent can optionally feed
  `profile.medications` through `usePDTC.observe()` to drive the real
  filter for the live sensor-loop phase, but screens should always fall back
  to the bundled snapshot for rendering.

## Testing

- Unit tests in `src/lib/demo/__tests__/demoPhase.test.ts` cover every
  helper, every phase, and the monotonic-growth invariants:
  - Observations grow phase to phase.
  - Symptoms list never shrinks.
  - Scenario insights never shrink.
- Run with `npx jest src/lib/demo/__tests__/`.

## File scope

Opus 4.7 agent owns:

- `src/lib/demo/demoPhase.ts`
- `src/lib/demo/phaseProfiles.ts`
- `src/lib/demo/phaseScenarios.ts`
- `src/components/demo/PhaseScrubber.tsx`
- `src/components/demo/DemoBadge.tsx`
- `src/components/demo/index.ts`
- `src/screens/NewPatientOnboarding.tsx`
- Tests under `src/lib/demo/__tests__/`

The spine deliberately does **not** touch:

- `App.tsx` (integration-glue agent)
- `useTavril`, `useAudioCapture`, `usePDTC`
- `src/lib/algorithms/`, `src/lib/pk/`, `src/lib/tools/`, `src/lib/vision/`,
  `src/lib/clinicalRouter/`, `src/lib/voice/`, `src/lib/voiceVitals/`
- `src/components/bodyscope/`, `voicevitals/`, `scribe/`, `restaurant/`,
  `vision/`
- `BodyScope`, `VoiceVitals`, `VisitScribe`, `Restaurant`,
  `UserJourney/*` screens

The integration is one-way: those agents' code gains phase awareness by
consuming `useDemoPhase()` + `getProfileForPhase()`; the demo package
never imports from them.
