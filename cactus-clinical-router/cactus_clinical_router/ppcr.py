"""PPCR — Privacy-Preserving Cloud Routing.

When the 7D policy decides a query should go to the cloud, PPCR rewrites the
query so PII is replaced with opaque tokens. Drug names, conditions, and dose
*ranges* (but not exact doses attached to a named patient) are preserved —
they're public medical information and the cloud needs them to answer.

On the way back, `repersonalize()` swaps tokens back to the original values so
the patient-facing response reads naturally.

This module is pure Python + stdlib. No ML. Designed to run in <10ms per query.
"""

from __future__ import annotations

import math
import random
import re
from dataclasses import dataclass, field
from datetime import date
from typing import Any

from .policies import _COMMON_FIRST_NAMES, _PII_PATTERNS
from .types import Query


@dataclass
class PIIMapping:
    """Reversible mapping produced by `strip_pii`.

    tokens: token → original_value (e.g. "PATIENT_1" → "Sarah Johnson").
    meta: anything else useful for re-personalization.
    """

    tokens: dict[str, str] = field(default_factory=dict)
    meta: dict[str, Any] = field(default_factory=dict)


# Reserve tokens that we treat as opaque placeholders. Order matters for
# deterministic re-personalization.
_TOKEN_PREFIXES: dict[str, str] = {
    "name": "PATIENT",
    "caregiver": "CAREGIVER",
    "phone": "PHONE",
    "email": "EMAIL",
    "ssn": "SSN",
    "mrn": "MRN",
    "dob": "DOB",
    "zip": "ZIP",
    "address": "ADDRESS",
    "dose": "DOSE",
    "health_card": "HEALTHCARD",
}


def _age_band(dob_str: str, today: date | None = None) -> str:
    """Turn a DOB like '03/14/1978' into an age band string like 'AGE_45_54'."""
    today = today or date.today()
    # Parse mm/dd/yyyy or mm-dd-yyyy.
    parts = re.split(r"[/-]", dob_str)
    if len(parts) != 3:
        return "AGE_UNKNOWN"
    try:
        month, day, year = int(parts[0]), int(parts[1]), int(parts[2])
    except ValueError:
        return "AGE_UNKNOWN"
    birthday = date(year, month, day)
    age = today.year - birthday.year - (
        (today.month, today.day) < (birthday.month, birthday.day)
    )
    lower = (age // 10) * 10
    upper = lower + 9
    return f"AGE_{lower}_{upper}"


def _zip3(zip_str: str) -> str:
    """'90210' or '90210-1234' → 'ZIP3_902'. Preserves geographic approximation
    while dropping the last two digits that pinpoint block-level identity."""
    digits = re.sub(r"\D", "", zip_str)
    return f"ZIP3_{digits[:3]}" if len(digits) >= 3 else "ZIP3_XXX"


class PPCRProcessor:
    """Strips PII from queries before cloud routing and re-inserts it on return.

    Typical usage:
        ppcr = PPCRProcessor()
        anon_query, mapping = ppcr.strip_pii(query)
        cloud_response = cloud_fn(anon_query)
        final_response = ppcr.repersonalize(cloud_response, mapping)
    """

    def __init__(self, preserve_doses: bool = False) -> None:
        """
        Args:
            preserve_doses: If True, exact numeric doses like '50 mg' are left
                inline. If False (default), they're tokenized as DOSE_X and
                restored on repersonalize. Most clinical cloud calls benefit
                from keeping the dose visible, but some deployments need to
                redact even that — hence the flag.
        """
        self.preserve_doses = preserve_doses

    # ------------------------------------------------------------------
    # strip_pii
    # ------------------------------------------------------------------

    def strip_pii(self, query: Query) -> tuple[Query, PIIMapping]:
        """Return (anonymized_query, mapping) ready for cloud dispatch."""
        text = query.text
        mapping = PIIMapping()

        # Stable per-type counters so PATIENT_1 is always the first patient.
        counters: dict[str, int] = {k: 0 for k in _TOKEN_PREFIXES}

        def _next_token(kind: str) -> str:
            counters[kind] += 1
            return f"{_TOKEN_PREFIXES[kind]}_{counters[kind]}"

        def _substitute(pattern: re.Pattern[str], kind: str, transform=None) -> None:
            nonlocal text
            out: list[str] = []
            last = 0
            for m in pattern.finditer(text):
                out.append(text[last:m.start()])
                original = m.group(0)
                if transform is not None:
                    token = transform(original)
                else:
                    token = _next_token(kind)
                mapping.tokens[token] = original
                out.append(token)
                last = m.end()
            out.append(text[last:])
            text = "".join(out)

        # Order matters — apply the most specific patterns first so we don't
        # have a health_card number swallowed by the generic phone regex.
        _substitute(_PII_PATTERNS["ssn"], "ssn")
        _substitute(_PII_PATTERNS["mrn"], "mrn")
        _substitute(_PII_PATTERNS["health_card"], "health_card")
        _substitute(_PII_PATTERNS["phone"], "phone")
        _substitute(_PII_PATTERNS["email"], "email")
        _substitute(_PII_PATTERNS["address"], "address")

        # DOB → AGE_BAND. Preserve information, drop identity.
        def _dob_token(raw: str) -> str:
            band = _age_band(raw)
            # Store the original so we can re-personalize if needed.
            key = f"DOB_{counters['dob'] + 1}"
            counters["dob"] += 1
            # Swap raw for band in mapping, not the raw text — we're dropping
            # the exact DOB intentionally.
            mapping.meta.setdefault("age_bands", {})[key] = band
            return band

        _substitute(_PII_PATTERNS["dob"], "dob", transform=_dob_token)

        # ZIP → ZIP3. Same idea.
        def _zip_token(raw: str) -> str:
            band = _zip3(raw)
            key = f"ZIP_{counters['zip'] + 1}"
            counters["zip"] += 1
            mapping.meta.setdefault("zip3", {})[key] = band
            return band

        _substitute(_PII_PATTERNS["zip"], "zip", transform=_zip_token)

        # Doses.
        if not self.preserve_doses:
            _substitute(_PII_PATTERNS["dose"], "dose")

        # First-name replacement. Done after regex PII so we don't try to
        # replace names inside a token like 'PATIENT_1'.
        text = self._tokenize_names(text, mapping, counters)

        # Preserve any structured context — drugs, diagnoses — and copy over
        # the stripped text into a new Query. We keep the sensitivity_override
        # so downstream still respects user intent.
        new_context = dict(query.context)
        new_context["_ppcr_anonymized"] = True
        anon_query = Query(
            text=text,
            context=new_context,
            sensitivity_override=query.sensitivity_override,
        )
        return anon_query, mapping

    def _tokenize_names(
        self,
        text: str,
        mapping: PIIMapping,
        counters: dict[str, int],
    ) -> str:
        """Replace recognized first names with PATIENT_N tokens."""

        def _repl(match: re.Match[str]) -> str:
            original = match.group(0)
            if original.lower() in _COMMON_FIRST_NAMES:
                counters["name"] += 1
                token = f"{_TOKEN_PREFIXES['name']}_{counters['name']}"
                mapping.tokens[token] = original
                return token
            return original

        return re.sub(r"\b[A-Za-z]+\b", _repl, text)

    # ------------------------------------------------------------------
    # repersonalize
    # ------------------------------------------------------------------

    def repersonalize(self, anon_response: str, mapping: PIIMapping) -> str:
        """Swap tokens in the cloud response back to original values.

        Replacements are applied longest-token-first so PATIENT_10 doesn't get
        eaten by a prefix match for PATIENT_1.
        """
        if not mapping.tokens:
            return anon_response

        result = anon_response
        for token in sorted(mapping.tokens.keys(), key=len, reverse=True):
            result = result.replace(token, mapping.tokens[token])
        return result

    # ------------------------------------------------------------------
    # Differential-privacy noise (for telemetry pings, not query content)
    # ------------------------------------------------------------------

    def differential_privacy_noise(
        self, telemetry: dict[str, Any], eps: float = 1.0
    ) -> dict[str, Any]:
        """Return a copy of telemetry with Laplace noise added to numeric fields.

        Args:
            telemetry: Dict of metric name → numeric value.
            eps: Privacy budget. Lower ε = more noise = stronger privacy.

        Only numeric (int, float) values are perturbed. Non-numeric fields are
        copied through unchanged. Uses stdlib `random` with a Laplace sampler
        — sufficient for hackathon-grade telemetry, not cryptographic DP.
        """
        if eps <= 0:
            raise ValueError("eps must be > 0")
        noisy: dict[str, Any] = {}
        scale = 1.0 / eps
        for key, value in telemetry.items():
            if isinstance(value, bool):
                # bool before int check, since bool is a subclass of int.
                noisy[key] = value
            elif isinstance(value, (int, float)):
                # Inverse-CDF Laplace sample.
                u = random.random() - 0.5
                noise = -scale * math.copysign(1.0, u) * math.log(1 - 2 * abs(u))
                noisy[key] = value + noise
            else:
                noisy[key] = value
        return noisy
