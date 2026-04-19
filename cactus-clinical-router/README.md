# cactus-clinical-router

> Clinical-aware routing policy for the [Cactus SDK](https://github.com/cactus-compute) — healthcare LLM compliance + privacy in one drop-in wrapper.

[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)
[![Python 3.10+](https://img.shields.io/badge/python-3.10+-blue.svg)](https://www.python.org/downloads/)
[![Tests](https://img.shields.io/badge/tests-76%20passing-brightgreen.svg)](./tests)

`cactus-clinical-router` wraps any `cactus_complete()`-compatible function with a 7-dimensional policy that decides, for every clinical query, whether to answer **on-device** (Cactus / Gemma), send it to the **cloud with PII stripped (PPCR)**, run **local with optional cloud verification**, or **refuse** outright.

It ships with:

- **7 routing dimensions** — criticality, PII density, latency budget, battery/network, local-model confidence, query novelty, and per-session consent.
- **PPCR (Privacy-Preserving Cloud Routing)** — reversible PII tokenization so you can talk to a cloud LLM without leaking names, DOBs, MRNs, phone numbers, SSNs, addresses, or exact doses.
- **On-device audit log** — every query that left the device, with the stripped text and the policy rationale, so patients can see what their phone shared.
- **Zero heavy deps** — pure Python + stdlib. No PyTorch, no spaCy, no transformers. `route()` is <5ms.

---

## Why does Cactus need this?

Cactus makes it trivial to ship a small model on-device. That unlocks a whole class of healthcare products — but healthcare has constraints general Cactus apps don't:

- **FDA Clinical Decision Support carve-out** (21st Century Cures Act, §520(o)(1)(E)) — software can give patient-facing clinical information _only if_ the clinician can independently review the basis for the recommendation. Black-box cloud routing breaks that.
- **HIPAA / PIPEDA / GDPR** — sending a query that contains a patient's name, DOB, MRN, or address to a third-party LLM without a BAA is a reportable breach. On-device inference sidesteps the whole problem, but only _if_ the app actually stays on-device when it matters.
- **Life-threatening queries** (serotonin syndrome, QT prolongation, anaphylaxis, overdose) must not depend on cellular connectivity. Local-first is a safety requirement, not a nice-to-have.
- **Battery and latency** — a voice agent can't spend 1.5 seconds round-tripping a cloud model when the user is mid-conversation and the phone is at 12%.

The router makes those tradeoffs explicit, reviewable, and testable.

---

## Install

```bash
pip install cactus-clinical-router
```

Python 3.10+. No runtime dependencies beyond the standard library.

---

## Quickstart (15 lines)

```python
from cactus_clinical_router import ClinicalRouter, Query, Context

# Your on-device Cactus / Gemma completion function.
def cactus_complete(prompt: str) -> str:
    return "<local model response>"

# Optional: your cloud LLM (Claude, GPT, Gemini, ...).
def cloud_complete(prompt: str) -> str:
    return "<cloud model response>"

router = ClinicalRouter()

q = Query(text="My doctor just prescribed tramadol. I'm on sertraline 50mg. Serotonin syndrome risk?")
ctx = Context(cloud_consent=True, drug_db={"tramadol", "sertraline"}, latency_budget_ms=3000)

result = router.complete(q, ctx, cactus_complete, cloud_complete)
print(result.decision.value)   # "local"  — critical clinical query, stayed on-device
print(result.response)
print(result.rationale)        # "Critical clinical query (criticality=0.95); kept on-device."
```

---

## The 7 dimensions

Every `route()` call produces a `PolicyScores` object with these fields, each in `[0.0, 1.0]`:

| #   | Dimension          | What it measures                                                     | Signal                                                                                                                                                                                |
| --- | ------------------ | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `criticality`      | Is this a life-threatening clinical question?                        | Tiered keyword matcher — serotonin syndrome, QT prolongation, anaphylaxis, overdose, respiratory depression, seizure, etc.                                                            |
| 2   | `pii_density`      | How much PII is in the query text?                                   | Regex detectors for phone, email, SSN, MRN, DOB, ZIP, address, doses, health-card numbers, plus a first-name gazetteer.                                                               |
| 3   | `latency_pressure` | How tight is the response deadline?                                  | `latency_budget_ms` — <200ms → 1.0, >2000ms → 0.0.                                                                                                                                    |
| 4   | `battery_network`  | Is the device in degraded conditions?                                | Offline → 1.0 (hard). Battery <20% → 1.0. Cellular adds mild pressure.                                                                                                                |
| 5   | `confidence`       | How confident was the last local inference?                          | Passed in from Cactus's own confidence head. <0.5 → cloud verify becomes attractive.                                                                                                  |
| 6   | `novelty`          | Does the query mention drugs/compounds the local model doesn't know? | Explicitly declared drugs in `Query.context["drugs"]` plus free-text heuristics (drug-suffix detection, all-caps acronyms, biologic suffixes like `-mab`, `-nib`, `-iran`, `-ersen`). |
| 7   | `consent`          | Has the user opted in to cloud usage this session?                   | Hard boolean gate. No consent → never cloud, period.                                                                                                                                  |

### Decision logic (in priority order)

1. `sensitivity_override == "force_local"` → **LOCAL**
2. Offline → **LOCAL**
3. No consent → **LOCAL**
4. Battery <10% → **LOCAL**
5. Criticality >0.8 AND latency_budget <1s → **LOCAL**
6. PII density ≥0.95 AND confidence <0.3 → **REFUSE**
7. Criticality >0.8 AND PII >0.5 → **LOCAL** (never leak critical + identifying context)
8. Criticality >0.8 → **LOCAL**
9. (Novelty >0.6 OR confidence <0.5) AND PII >0.6 → **LOCAL_WITH_CLOUD_VERIFY**
10. (Novelty >0.6 OR confidence <0.5) → **CLOUD_WITH_PII_STRIP**
11. Default → **LOCAL**

The logic is easy to audit, easy to unit-test, and easy to customize — every policy is a callable you can override at `ClinicalRouter(policies=...)` construction time.

---

## PPCR — Privacy-Preserving Cloud Routing

When the router does pick a cloud path, **PPCR** rewrites the query before it leaves the device and re-personalizes the response on return. Drug names and condition names are preserved (they're public clinical info); names, DOBs, phone numbers, SSNs, MRNs, addresses, and exact doses are tokenized.

### Before / after

```
ORIGINAL:
  Sarah Johnson, DOB 03/14/1978, phone 555-123-4567, email sarah.johnson@example.com,
  lives at 123 Main Street zip 90210. She takes metformin 500mg daily
  and was just prescribed inclisiran.

STRIPPED (sent to cloud):
  PATIENT_1 Johnson, DOB AGE_40_49, phone PHONE_1, email EMAIL_1,
  lives at ADDRESS_1 zip ZIP3_902. She takes metformin DOSE_1 daily
  and was just prescribed inclisiran.
```

Mapping stays in memory, on-device, for the lifetime of the request. `repersonalize()` swaps the tokens back before returning the cloud response to the user. The cloud _never_ sees the raw PII.

PPCR also includes a Laplace-noise helper (`differential_privacy_noise`) for the separate problem of sending aggregate telemetry back to Cactus — opt-in, ε-tunable.

### Design notes

- **Order-of-operations matters.** SSN and MRN regexes run before the general phone regex so a health-card number never gets mis-tagged as a phone.
- **Drug names are preserved intentionally.** They're the medical semantics the cloud needs to answer correctly. Doses are tokenized by default because "80 mg" attached to a named patient _is_ PII; pass `PPCRProcessor(preserve_doses=True)` if your threat model disagrees.
- **DOB → `AGE_XX_XX`** collapses to a decade band. `ZIP5 → ZIP3` preserves regional context while dropping block-level identity.
- **Token replacement is length-sorted.** `PATIENT_10` is restored before `PATIENT_1` so prefix collisions can't corrupt the output.

---

## Audit log

Every routing decision — cloud or local — is written to `router.audit`. Cloud entries carry the _stripped_ query preview (never the original). Entries expose the full `PolicyScores` and a human-readable rationale.

```python
for entry in router.audit.export_to_user():
    print(entry["decision"], entry["rationale"], entry["stripped_query_preview"])
```

You can give this list to the user verbatim — it's the "here's what left your phone" screen.

For persistence, instantiate the log with a JSONL file path:

```python
from cactus_clinical_router import ClinicalRouter, AuditLog

router = ClinicalRouter(audit=AuditLog(persist_path="~/.tavril/audit.jsonl"))
```

---

## Integration with Cactus

`cactus-clinical-router` never imports Cactus. Instead, you pass your `cactus_complete()` callable in at request time:

```python
from cactus import cactus_complete  # your Cactus SDK import
from cactus_clinical_router import ClinicalRouter, Query, Context

router = ClinicalRouter()

def answer(user_text: str, session) -> str:
    q = Query(text=user_text, context={"drugs": session.known_drugs})
    ctx = Context(
        battery_percent=device.battery_percent,
        network_state=device.network,           # "offline" | "cellular" | "wifi"
        latency_budget_ms=session.budget_ms,
        last_cactus_confidence=session.last_conf,
        cloud_consent=session.cloud_consent,
        drug_db=session.drug_db,
    )
    return router.complete(q, ctx, cactus_complete, cloud_fn=session.cloud_complete).response
```

Dependency injection keeps the router testable without a Cactus install and portable to any other on-device runtime.

---

## API reference

### `ClinicalRouter`

```python
ClinicalRouter(
    policies: dict[str, Policy] | None = None,
    *,
    ppcr_enabled: bool = True,
    ppcr: PPCRProcessor | None = None,
    audit: AuditLog | None = None,
)
```

- **`route(query, ctx) -> RouteDecision`** — fast policy evaluation. <5ms.
- **`complete(query, ctx, cactus_complete_fn, cloud_fn=None) -> RouteResult`** — end-to-end execute + PPCR + audit.
- **`explain(query, ctx) -> dict`** — returns `{"decision", "scores", "rationale"}` for UI or debugging.

### `RouteDecision`

Enum of `LOCAL | CLOUD_WITH_PII_STRIP | LOCAL_WITH_CLOUD_VERIFY | REFUSE`.

### `Query`

```python
Query(text: str, context: dict = {}, sensitivity_override: str | None = None)
```

`sensitivity_override` accepts `"force_local"`, `"no_cloud"`, or `"critical"`.

### `Context`

```python
Context(
    battery_percent: float = 100.0,
    network_state: str = "wifi",           # "offline" | "cellular" | "wifi"
    latency_budget_ms: int = 5000,
    last_cactus_confidence: float = 1.0,
    cloud_consent: bool = False,
    drug_db: set[str] = set(),
)
```

### `PPCRProcessor`

```python
PPCRProcessor(preserve_doses: bool = False)
PPCRProcessor.strip_pii(query) -> (anon_query, mapping)
PPCRProcessor.repersonalize(anon_response, mapping) -> str
PPCRProcessor.differential_privacy_noise(telemetry, eps=1.0) -> dict
```

### `AuditLog`

```python
AuditLog(persist_path=None, max_in_memory=1000)
AuditLog.export_to_user() -> list[dict]
AuditLog.export_cloud_only() -> list[dict]
AuditLog.clear()
```

---

## Performance

Measured on an M-series MacBook, Python 3.14:

| Operation                   | Target | Measured                        |
| --------------------------- | ------ | ------------------------------- |
| `route()`                   | <5ms   | ~0.05ms per call (100-call avg) |
| `PPCRProcessor.strip_pii()` | <10ms  | ~0.5ms per call (50-call avg)   |
| Full test suite             | <5s    | **0.07s**                       |

Run `pytest` from the repo root to reproduce.

---

## Running the examples

```bash
python examples/basic_routing.py
python examples/tavril_example.py   # the two canonical hackathon demo queries
python examples/pii_protection.py     # PPCR before/after demo
```

### Demo: critical drug-interaction query

```
Query   : My doctor just prescribed tramadol. I'm on sertraline 50mg.
          Will this cause serotonin syndrome?
Decision: local
Scores  :
  - criticality       : 0.95
  - pii_density       : 0.15
  - latency_pressure  : 0.00
  - battery_network   : 0.00
  - confidence        : 1.00
  - novelty           : 0.00
  - consent           : 1.00
Why     : Critical clinical query (criticality=0.95); kept on-device.
```

### Demo: novel research query

```
Query   : What's the latest research on CRISPR-based PCSK9 inhibition
          for hypercholesterolemia?
Decision: cloud_stripped
Scores  :
  - criticality       : 0.10
  - pii_density       : 0.00
  - latency_pressure  : 0.00
  - battery_network   : 0.00
  - confidence        : 1.00
  - novelty           : 0.95
  - consent           : 1.00
Why     : Cloud candidate (novelty=0.95, conf=1.00); PII stripped before dispatch.
```

---

## Contributing

We'd love contributions — new criticality keywords, better PII detectors for non-English locales, integration adapters for specific cloud providers, or improved novelty heuristics. Good first issues:

- [ ] Add Spanish / French first-name gazetteers.
- [ ] Implement ICD-10 allow-list for the novelty scorer.
- [ ] WebAssembly build for browser-side Cactus deployments.
- [ ] Plug in a small local classifier for criticality (keeping it <10MB).

```bash
git clone https://github.com/tavril/cactus-clinical-router
cd cactus-clinical-router
pip install -e ".[dev]"
pytest
```

All code changes need tests, and `pytest` must stay green.

---

## License

MIT — see [LICENSE](./LICENSE).

---

## Attribution

_Contributed by [Tavril](https://tavril.health) (YC S26 applicant) for the Cactus Voice Agents Hackathon — YC × Google DeepMind × Cactus, April 18–19, 2026._

Built by Arav Kekane and Aarya Prakash.
