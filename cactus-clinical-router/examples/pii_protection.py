"""PPCR demo — before/after PII masking.

Shows:
  1. A query with heavy PII.
  2. The stripped version sent to the cloud.
  3. The re-personalized response returned to the user.

Run: python examples/pii_protection.py
"""

from cactus_clinical_router import PPCRProcessor, Query


def fake_cloud(prompt: str) -> str:
    """Echo the stripped prompt back with advice — shows tokens are preserved."""
    return (
        f"Hi {prompt.split()[0]}, based on the information provided, "
        "consider following up with your care team about the new prescription."
    )


def main() -> None:
    original = Query(
        text=(
            "Sarah Johnson, DOB 03/14/1978, phone 555-123-4567, email "
            "sarah.johnson@example.com, lives at 123 Main Street zip 90210. "
            "She takes metformin 500mg daily and was just prescribed inclisiran."
        )
    )

    ppcr = PPCRProcessor()
    stripped, mapping = ppcr.strip_pii(original)

    print("ORIGINAL QUERY")
    print("-" * 80)
    print(original.text)
    print()
    print("STRIPPED (safe for cloud) — notice drug names kept, PII tokenized")
    print("-" * 80)
    print(stripped.text)
    print()
    print("MAPPING (stays on device)")
    print("-" * 80)
    for token, raw in mapping.tokens.items():
        print(f"  {token:<16} -> {raw}")
    print()
    cloud_response = fake_cloud(stripped.text)
    print("CLOUD RESPONSE (uses tokens)")
    print("-" * 80)
    print(cloud_response)
    print()
    final = ppcr.repersonalize(cloud_response, mapping)
    print("USER-FACING RESPONSE (tokens swapped back)")
    print("-" * 80)
    print(final)


if __name__ == "__main__":
    main()
