"""The two canonical hackathon demo queries.

Query A — Critical drug interaction:
    "My doctor just prescribed tramadol. I'm on sertraline 50mg.
     Will this cause serotonin syndrome?"

    Expected decision: LOCAL
    - criticality ~0.95 (serotonin syndrome)
    - pii_density ~0.2 (dose mentioned)
    - consent true
    - Critical clinical → never leave the device.

Query B — Novel research lookup:
    "What's the latest research on CRISPR-based PCSK9 inhibition
     for hypercholesterolemia?"

    Expected decision: CLOUD_WITH_PII_STRIP
    - criticality ~0.1 (research)
    - novelty high (not in local drug_db)
    - consent true
    - Benign + novel → stripped cloud lookup.

Run: python examples/tavril_example.py
"""

from cactus_clinical_router import ClinicalRouter, Context, Query


def local_llm(prompt: str) -> str:
    return (
        "⚠️ Serotonin syndrome risk: tramadol + SSRI. "
        "Stop tramadol and contact your prescriber now."
    )


def cloud_llm(prompt: str) -> str:
    return (
        "Inclisiran (siRNA, twice-yearly SC) and ongoing CRISPR-Cas9 PCSK9 "
        "knockout trials (e.g. VERVE-101) target durable LDL-C lowering..."
    )


def print_banner(title: str) -> None:
    line = "=" * len(title)
    print(f"\n{line}\n{title}\n{line}")


def demo(router: ClinicalRouter, q: Query, ctx: Context) -> None:
    explained = router.explain(q, ctx)
    print(f"  Query   : {q.text}")
    print(f"  Decision: {explained['decision']}")
    print("  Scores  :")
    for k, v in explained["scores"].items():
        print(f"    - {k:<18}: {v:.2f}")
    print(f"  Why     : {explained['rationale']}")
    result = router.complete(q, ctx, local_llm, cloud_llm)
    print(f"  Answer  : {result.response}")


def main() -> None:
    router = ClinicalRouter()

    print_banner("Query A — Critical drug interaction (should stay LOCAL)")
    q_a = Query(
        text=(
            "My doctor just prescribed tramadol. I'm on sertraline 50mg. "
            "Will this cause serotonin syndrome?"
        )
    )
    ctx_a = Context(
        cloud_consent=True,
        drug_db={"tramadol", "sertraline", "metformin", "lisinopril"},
        latency_budget_ms=3000,
    )
    demo(router, q_a, ctx_a)

    print_banner("Query B — Novel research (should go CLOUD_WITH_PII_STRIP)")
    q_b = Query(
        text=(
            "What's the latest research on CRISPR-based PCSK9 inhibition "
            "for hypercholesterolemia?"
        )
    )
    ctx_b = Context(
        cloud_consent=True,
        drug_db={"tramadol", "sertraline", "metformin", "lisinopril"},
        latency_budget_ms=5000,
    )
    demo(router, q_b, ctx_b)

    print_banner("Audit log — 'here's what left the device'")
    for entry in router.audit.export_to_user():
        print(
            f"  [{entry['decision']}] cloud_called={entry['cloud_called']} "
            f"criticality={entry['criticality']:.2f} "
            f"pii={entry['pii_density']:.2f} novelty={entry['novelty']:.2f}"
        )


if __name__ == "__main__":
    main()
