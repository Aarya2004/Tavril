"""The 7 dimensions that decide how a clinical query gets routed.

Each policy is a pure function that takes (query, ctx) and returns a float in
[0.0, 1.0] scoring that dimension. The ClinicalRouter composes all seven into
a single RouteDecision.

Design note: these are intentionally cheap — regex + keyword lists only. No ML
model loads, no external calls. The whole policy evaluation targets <5ms so the
router never becomes the bottleneck in a voice-agent turn.
"""

from __future__ import annotations

import re

from .types import Context, Query

# ---------------------------------------------------------------------------
# 1. Criticality — is this a life-threatening clinical query?
# ---------------------------------------------------------------------------

# Tier 1: immediate life-threat — serotonin syndrome, anaphylaxis, QT, etc.
# Each keyword is a literal substring match against lowercased text.
CRITICAL_KEYWORDS_TIER1: tuple[str, ...] = (
    "serotonin syndrome",
    "anaphylaxis",
    "anaphylactic",
    "qt prolongation",
    "qtc prolongation",
    "torsades",
    "respiratory depression",
    "respiratory arrest",
    "overdose",
    "suicidal",
    "suicide",
    "self-harm",
    "chest pain",
    "stroke",
    "heart attack",
    "myocardial infarction",
    "stevens-johnson",
    "toxic epidermal necrolysis",
    "agranulocytosis",
    "neuroleptic malignant",
    "malignant hyperthermia",
    "severe bleeding",
    "hemorrhage",
    "sepsis",
    "septic shock",
    "hypoglycemia",
    "diabetic ketoacidosis",
    "dka",
    "unconscious",
    "can't breathe",
    "cannot breathe",
    "seizure",
    "status epilepticus",
)

# Tier 2: serious clinical concern — interactions, contraindications, warnings.
CRITICAL_KEYWORDS_TIER2: tuple[str, ...] = (
    "drug interaction",
    "contraindication",
    "contraindicated",
    "black box warning",
    "maoi",
    "ssri",
    "snri",
    "warfarin",
    "lithium",
    "digoxin",
    "insulin",
    "allergic reaction",
    "severe allergy",
    "pregnancy",
    "pregnant",
    "breastfeeding",
    "kidney failure",
    "renal failure",
    "liver failure",
    "hepatic failure",
    "elderly",
    "pediatric",
    "infant",
)

# Tier 3: everyday medication questions — still clinical, but not dangerous.
CRITICAL_KEYWORDS_TIER3: tuple[str, ...] = (
    "side effect",
    "side effects",
    "dose",
    "dosage",
    "missed dose",
    "taper",
    "withdrawal",
    "refill",
    "generic",
    "brand name",
)


def criticality_score(query: Query) -> float:
    """Score how life-or-death the query is. 1.0 = immediate danger, 0.0 = benign.

    Uses tiered keyword matching. An explicit `sensitivity_override="critical"`
    short-circuits to 1.0 — respecting the user's own judgment.
    """
    if query.sensitivity_override == "critical":
        return 1.0

    text = query.text.lower()

    tier1_hits = sum(1 for kw in CRITICAL_KEYWORDS_TIER1 if kw in text)
    if tier1_hits >= 1:
        # Any tier-1 keyword is enough to declare critical.
        return min(1.0, 0.9 + 0.05 * tier1_hits)

    tier2_hits = sum(1 for kw in CRITICAL_KEYWORDS_TIER2 if kw in text)
    if tier2_hits >= 1:
        return min(0.8, 0.55 + 0.1 * tier2_hits)

    tier3_hits = sum(1 for kw in CRITICAL_KEYWORDS_TIER3 if kw in text)
    if tier3_hits >= 1:
        return min(0.4, 0.2 + 0.05 * tier3_hits)

    return 0.1


# ---------------------------------------------------------------------------
# 2. PII density — how much personally identifiable data is in this query?
# ---------------------------------------------------------------------------

# Simple regex-based PII detectors. These are deliberately conservative — false
# positives are fine, false negatives are not.
_PII_PATTERNS: dict[str, re.Pattern[str]] = {
    # NANP phone numbers: (555) 555-5555, 555-555-5555, 555.555.5555, +1 555 555 5555.
    "phone": re.compile(r"\b(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}\b"),
    # Email addresses.
    "email": re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b"),
    # US SSN.
    "ssn": re.compile(r"\b\d{3}-\d{2}-\d{4}\b"),
    # MRN (medical record number) — heuristic: "MRN" followed by 5+ digits.
    "mrn": re.compile(r"\bMRN[:\s#]*\d{5,}\b", re.IGNORECASE),
    # DOB-ish dates.
    "dob": re.compile(r"\b(?:0?[1-9]|1[0-2])[/-](?:0?[1-9]|[12]\d|3[01])[/-](?:19|20)\d{2}\b"),
    # ZIP5 / ZIP9.
    "zip": re.compile(r"\b\d{5}(?:-\d{4})?\b"),
    # Street address heuristic: number + word + street-type.
    "address": re.compile(
        r"\b\d{1,5}\s+[A-Za-z][A-Za-z\s]{1,30}\s+(?:st|street|ave|avenue|blvd|boulevard|rd|road|ln|lane|dr|drive|way|ct|court)\b",
        re.IGNORECASE,
    ),
    # Specific doses — "50 mg", "2.5 mcg", "100mg".
    "dose": re.compile(r"\b\d+(?:\.\d+)?\s?(?:mg|mcg|µg|ml|g|iu|units?)\b", re.IGNORECASE),
    # Health card / insurance policy — 9-12 digit blob often separated by dashes.
    "health_card": re.compile(r"\b\d{4}[-\s]?\d{3}[-\s]?\d{3}\b"),
}

# Common first names. Kept short; a full gazetteer lives in production
# deployments. For hackathon purposes we catch the most common English ones
# plus a handful of non-English to reduce bias.
_COMMON_FIRST_NAMES: frozenset[str] = frozenset(
    {
        "james", "john", "robert", "michael", "william", "david", "richard",
        "joseph", "thomas", "charles", "mary", "patricia", "jennifer", "linda",
        "elizabeth", "barbara", "susan", "jessica", "sarah", "karen", "nancy",
        "lisa", "sandra", "donna", "carol", "ruth", "sharon", "emily", "kate",
        "anna", "arav", "aarya", "priya", "raj", "ahmed", "fatima", "liam",
        "noah", "emma", "olivia", "ava", "sophia", "mia", "isabella", "amelia",
    }
)


def pii_density(query: Query) -> float:
    """Rough PII density in [0, 1]. Higher = more PII.

    Score = min(1.0, weighted_hits / normalization_factor). Different PII
    types weight differently — SSN and MRN score much higher than a first
    name or a ZIP code.
    """
    text = query.text
    lowered = text.lower()

    # Weighted pattern matches.
    weights = {
        "phone": 0.25,
        "email": 0.25,
        "ssn": 0.6,
        "mrn": 0.6,
        "dob": 0.35,
        "zip": 0.1,
        "address": 0.4,
        "dose": 0.15,
        "health_card": 0.5,
    }
    score = 0.0
    for key, pattern in _PII_PATTERNS.items():
        if pattern.search(text):
            score += weights[key]

    # First-name hits.
    tokens = re.findall(r"\b[A-Za-z]+\b", lowered)
    name_hits = sum(1 for t in tokens if t in _COMMON_FIRST_NAMES)
    if name_hits:
        score += min(0.25, 0.1 * name_hits)

    # Explicit override always wins.
    if query.sensitivity_override == "no_cloud":
        score = max(score, 1.0)

    return min(1.0, score)


# ---------------------------------------------------------------------------
# 3. Latency pressure — tight budget forces local.
# ---------------------------------------------------------------------------

def latency_pressure(ctx: Context) -> float:
    """Score in [0, 1] expressing how tight the latency budget is.

    >2000ms → 0.0 (plenty of time, cloud is fine)
    ~1000ms → ~0.5
    <500ms  → ~1.0 (must stay on-device)
    """
    budget = ctx.latency_budget_ms
    if budget >= 2000:
        return 0.0
    if budget <= 200:
        return 1.0
    # Linear interpolation between 200 and 2000.
    return max(0.0, min(1.0, (2000 - budget) / 1800))


# ---------------------------------------------------------------------------
# 4. Battery / network — degraded conditions force local.
# ---------------------------------------------------------------------------

def battery_network_score(ctx: Context) -> float:
    """Score in [0, 1]. Higher = worse conditions for cloud use."""
    # Offline is absolute — can't do cloud regardless.
    if ctx.network_state == "offline":
        return 1.0

    battery_component = 0.0
    if ctx.battery_percent < 20:
        battery_component = 1.0
    elif ctx.battery_percent < 40:
        battery_component = 0.5
    elif ctx.battery_percent < 60:
        battery_component = 0.2

    network_component = 0.0
    if ctx.network_state == "cellular":
        # Cellular is fine, but we prefer wifi for longer payloads.
        network_component = 0.25

    return min(1.0, max(battery_component, network_component))


# ---------------------------------------------------------------------------
# 5. Confidence — low Cactus confidence means cloud verify is worth it.
# ---------------------------------------------------------------------------

def confidence_score(ctx: Context) -> float:
    """Return the stored last_cactus_confidence directly.

    Kept as a function so the router stays symmetric — every dimension is a
    callable, every one produces a float.
    """
    return ctx.last_cactus_confidence


# ---------------------------------------------------------------------------
# 6. Novelty — is any drug/term in the query outside the local model's DB?
# ---------------------------------------------------------------------------

# Stopwords so we don't spuriously flag "the" as a novel drug.
_STOPWORDS: frozenset[str] = frozenset(
    {
        "the", "a", "an", "is", "are", "am", "was", "were", "be", "been",
        "being", "have", "has", "had", "do", "does", "did", "will", "would",
        "should", "could", "may", "might", "must", "can", "i", "you", "he",
        "she", "it", "we", "they", "my", "your", "his", "her", "its", "our",
        "their", "this", "that", "these", "those", "and", "or", "but", "if",
        "then", "so", "than", "as", "at", "by", "for", "from", "in", "into",
        "of", "on", "to", "with", "about", "after", "before", "during",
        "while", "what", "when", "where", "why", "how", "who", "whom",
        "whose", "which", "not", "no", "yes", "me", "him", "them", "us",
    }
)

# Common English medical words we don't want to flag as novel drugs.
_MEDICAL_STOPWORDS: frozenset[str] = frozenset(
    {
        "doctor", "dose", "dosage", "taking", "take", "tablet", "pill",
        "medication", "medicine", "drug", "prescription", "prescribed",
        "symptom", "symptoms", "pain", "headache", "nausea", "fever",
        "patient", "treatment", "therapy", "day", "days", "week", "weeks",
        "morning", "night", "evening", "milligram", "milligrams", "mg", "ml",
        # Everyday English verbs/adverbs commonly seen at sentence start.
        "tell", "tells", "told", "ask", "asks", "asked", "says", "said",
        "know", "knows", "knew", "think", "thought", "latest", "research",
        "about", "regarding", "concerning", "please", "thanks", "thank",
        "today", "tomorrow", "yesterday", "again", "also", "always", "never",
        "really", "maybe", "perhaps", "something", "anything", "nothing",
        "everything", "someone", "anyone", "everyone", "nobody", "somebody",
        "based", "hello", "hey",
        # Common medical-condition words — generic, not drugs.
        "diabetes", "hypertension", "cholesterol", "inhibition", "inhibitor",
        "therapy", "diagnosis",
    }
)


def _candidate_compounds(text: str) -> list[str]:
    """Extract capitalized tokens & drug-looking words as novelty candidates.

    Signals we treat as "could be a novel compound":
      - ALL-CAPS acronyms of 3+ letters (CRISPR, PCSK9, VEGF, mRNA-ish).
      - Mixed-case capitalized non-stopword tokens of 4+ chars.
      - Words ending in pharma drug suffixes (-mab, -nib, -statin, -tinib, ...).
      - Words ending in biologic/oligonucleotide suffixes (-iran, -ersen,
        -parin) so 'inclisiran' and 'volanesorsen' get flagged.
    """
    candidates: list[str] = []
    lowered = text.lower()

    # 1) ALL-CAPS acronyms (length >=3), optionally with a trailing digit.
    for match in re.findall(r"\b[A-Z]{3,}[0-9]*\b", text):
        low = match.lower()
        if low in _STOPWORDS or low in _MEDICAL_STOPWORDS:
            continue
        candidates.append(low)

    # 2) Mixed-case capitalized words of length 4+ (typical compound names).
    for match in re.findall(r"\b[A-Z][a-zA-Z\-]{3,}\b", text):
        low = match.lower()
        if low in _STOPWORDS or low in _MEDICAL_STOPWORDS:
            continue
        candidates.append(low)

    # 3) Drug / biologic suffix heuristics (lowercase body, 5+ chars).
    drug_suffixes = (
        "mab", "nib", "olol", "pril", "sartan", "statin", "cycline", "pine",
        "prazole", "azepam", "pram", "oxetine", "zole", "tinib", "ciclib",
        "parib", "vastin", "iran", "ersen", "orsen", "parin", "zumab",
        "ximab", "afenib",
    )
    for match in re.findall(r"\b[a-zA-Z]{5,}\b", lowered):
        if match in _STOPWORDS or match in _MEDICAL_STOPWORDS:
            continue
        if any(match.endswith(s) for s in drug_suffixes):
            candidates.append(match)

    return list(dict.fromkeys(candidates))  # dedupe preserving order


def novelty_score(query: Query, drug_db: set[str]) -> float:
    """Score in [0, 1]. Higher = query mentions compounds our local model doesn't know.

    Explicitly declared drugs in `query.context["drugs"]` are checked against
    drug_db directly — anything missing counts as novel. Freetext mentions are
    extracted heuristically.
    """
    declared = {d.lower() for d in query.context.get("drugs", []) if isinstance(d, str)}
    drug_db_lower = {d.lower() for d in drug_db}

    declared_unknown = declared - drug_db_lower
    freetext_candidates = _candidate_compounds(query.text)
    freetext_unknown = [c for c in freetext_candidates if c not in drug_db_lower]

    # If the caller declared drugs explicitly, weight declared_unknown heavily.
    if declared:
        if declared_unknown:
            return min(1.0, 0.7 + 0.1 * len(declared_unknown))
        # All declared drugs are known → only light weight to free-text.
        return min(0.3, 0.1 * len(freetext_unknown))

    # No declared drugs; rely on free-text heuristics.
    if not freetext_unknown:
        return 0.0
    # One unknown candidate (e.g. "CRISPR" or "inclisiran") is already strong
    # evidence the query wants literature lookup. More candidates compound.
    return min(1.0, 0.5 + 0.15 * len(freetext_unknown))


# ---------------------------------------------------------------------------
# 7. Consent — absolute boolean gate mapped onto [0, 1] for symmetry.
# ---------------------------------------------------------------------------

def consent_check(ctx: Context) -> float:
    """1.0 if the user has consented to cloud usage this session, else 0.0.

    The router treats this as a hard gate: no consent → no cloud path, ever.
    """
    return 1.0 if ctx.cloud_consent else 0.0
