"""Basic routing demo — 15 lines of real code.

Shows the canonical flow:
  1. Build a ClinicalRouter.
  2. Wrap any local-LLM callable as `cactus_complete_fn`.
  3. Call `router.complete()` — it decides local vs cloud, strips PII if needed,
     records an audit entry, and returns a RouteResult.

Run: python examples/basic_routing.py
"""

from cactus_clinical_router import ClinicalRouter, Context, Query


def my_local_llm(prompt: str) -> str:
    """Pretend this is Cactus's cactus_complete() running Gemma on-device."""
    return f"(local answer for: {prompt[:40]}...)"


def my_cloud_llm(prompt: str) -> str:
    """Pretend this is Claude/GPT over the network."""
    return f"(cloud answer for: {prompt[:40]}...)"


def main() -> None:
    router = ClinicalRouter()
    q = Query(text="What is the usual starting dose of metformin for type 2 diabetes?")
    ctx = Context(cloud_consent=True, drug_db={"metformin", "lisinopril"})
    result = router.complete(q, ctx, my_local_llm, my_cloud_llm)
    print(f"decision   : {result.decision.value}")
    print(f"rationale  : {result.rationale}")
    print(f"scores     : {result.scores.as_dict()}")
    print(f"latency_ms : {result.latency_ms:.2f}")
    print(f"response   : {result.response}")


if __name__ == "__main__":
    main()
