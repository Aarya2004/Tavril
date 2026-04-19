"""Tavril rule-based NLP agent — no external AI dependency."""
from interactions_db import DRUG_INTERACTIONS, SUPPLEMENT_INTERACTIONS
import re
import difflib
from typing import Optional
from dataclasses import dataclass, field
from datetime import datetime


@dataclass
class UserProfile:
    medications: list[dict] = field(default_factory=list)  # {name, category, added_at, reason}


@dataclass
class InteractionResult:
    drug1: str
    drug2: str
    severity: str  # severe|moderate|mild|none
    description: str
    citation: str
    safe_alternative: Optional[str] = None
    cascade: bool = False  # part of a cascade interaction chain


class TavrilAgent:
    """Rule-based voice agent — Cactus SDK stub compatible."""

    def __init__(self):
        self.profile = UserProfile()
        self._build_drug_lookup()

    def _build_drug_lookup(self):
        """Build normalized lookup with aliases."""
        # Common drug aliases/brand names → generic names
        self.aliases: dict[str, str] = {
            # SSRIs / Antidepressants
            "zoloft": "sertraline",
            "prozac": "fluoxetine",
            "lexapro": "escitalopram",
            "cipralex": "escitalopram",
            "celexa": "citalopram",
            "paxil": "paroxetine",
            "effexor": "venlafaxine",
            "cymbalta": "duloxetine",
            "wellbutrin": "bupropion",
            "zyban": "bupropion",
            "remeron": "mirtazapine",
            "elavil": "amitriptyline",
            "tofranil": "imipramine",
            # Statins
            "lipitor": "atorvastatin",
            "crestor": "rosuvastatin",
            "zocor": "simvastatin",
            "mevacor": "lovastatin",
            "pravachol": "pravastatin",
            # Antihypertensives
            "prinivil": "lisinopril",
            "zestril": "lisinopril",
            "altace": "ramipril",
            "norvasc": "amlodipine",
            "lopressor": "metoprolol",
            "toprol": "metoprolol",
            "toprol-xl": "metoprolol",
            "metoprolol succinate": "metoprolol",
            "tenormin": "atenolol",
            "inderal": "propranolol",
            "diovan": "valsartan",
            "cozaar": "losartan",
            "hyzaar": "losartan",
            "atacand": "candesartan",
            "avapro": "irbesartan",
            # Anticoagulants / Antiplatelets
            "coumadin": "warfarin",
            "jantoven": "warfarin",
            "plavix": "clopidogrel",
            "brilinta": "ticagrelor",
            "pradaxa": "dabigatran",
            "xarelto": "rivaroxaban",
            "eliquis": "apixaban",
            # Diabetes
            "glucophage": "metformin",
            "glumetza": "metformin",
            "glucotrol": "glipizide",
            "micronase": "glibenclamide",
            "diabeta": "glibenclamide",
            "amaryl": "glimepiride",
            "januvia": "sitagliptin",
            "jardiance": "empagliflozin",
            "invokana": "canagliflozin",
            "victoza": "liraglutide",
            "ozempic": "semaglutide",
            "trulicity": "dulaglutide",
            "toujeo": "insulin glargine",
            "lantus": "insulin glargine",
            "humalog": "insulin lispro",
            "novolog": "insulin aspart",
            "novorapid": "insulin aspart",
            # Thyroid
            "synthroid": "levothyroxine",
            "eltroxin": "levothyroxine",
            "armour thyroid": "desiccated thyroid",
            # Pain / NSAIDs
            "advil": "ibuprofen",
            "motrin": "ibuprofen",
            "aleve": "naproxen",
            "naprosyn": "naproxen",
            "celebrex": "celecoxib",
            "voltaren": "diclofenac",
            "tylenol": "acetaminophen",
            "paracetamol": "acetaminophen",
            "panadol": "acetaminophen",
            "ultram": "tramadol",
            "conzip": "tramadol",
            "percocet": "oxycodone",
            "oxycontin": "oxycodone",
            "vicodin": "hydrocodone",
            "norco": "hydrocodone",
            "dilaudid": "hydromorphone",
            "ms contin": "morphine",
            "duragesic": "fentanyl",
            # GI
            "prilosec": "omeprazole",
            "nexium": "esomeprazole",
            "prevacid": "lansoprazole",
            "protonix": "pantoprazole",
            "aciphex": "rabeprazole",
            "pepcid": "famotidine",
            "zantac": "ranitidine",
            "tagamet": "cimetidine",
            # Sleep / Anxiolytics
            "ambien": "zolpidem",
            "sonata": "zaleplon",
            "lunesta": "eszopiclone",
            "xanax": "alprazolam",
            "valium": "diazepam",
            "klonopin": "clonazepam",
            "ativan": "lorazepam",
            "librium": "chlordiazepoxide",
            # Antibiotics
            "zithromax": "azithromycin",
            "biaxin": "clarithromycin",
            "augmentin": "amoxicillin",
            "keflex": "cephalexin",
            "cipro": "ciprofloxacin",
            "levaquin": "levofloxacin",
            "flagyl": "metronidazole",
            "bactrim": "trimethoprim-sulfamethoxazole",
            "septra": "trimethoprim-sulfamethoxazole",
            "doxycycline hyclate": "doxycycline",
            # Cardiac
            "cardizem": "diltiazem",
            "verelan": "verapamil",
            "isoptin": "verapamil",
            "cordarone": "amiodarone",
            "pacerone": "amiodarone",
            "lanoxin": "digoxin",
            "lasix": "furosemide",
            "hydrodiuril": "hydrochlorothiazide",
            "aldactone": "spironolactone",
            "nitrostat": "nitroglycerin",
            "nitro-dur": "nitroglycerin",
            # Psychiatric
            "seroquel": "quetiapine",
            "abilify": "aripiprazole",
            "risperdal": "risperidone",
            "zyprexa": "olanzapine",
            "haldol": "haloperidol",
            "geodon": "ziprasidone",
            "clozaril": "clozapine",
            "depakote": "valproate",
            "depakene": "valproate",
            "lithobid": "lithium",
            "eskalith": "lithium",
            # Seizure
            "dilantin": "phenytoin",
            "tegretol": "carbamazepine",
            "trileptal": "oxcarbazepine",
            "lamictal": "lamotrigine",
            "keppra": "levetiracetam",
            "topamax": "topiramate",
            "neurontin": "gabapentin",
            "lyrica": "pregabalin",
            "luminal": "phenobarbital",
            # ADHD
            "adderall": "amphetamine",
            "ritalin": "methylphenidate",
            "concerta": "methylphenidate",
            "vyvanse": "lisdexamfetamine",
            "strattera": "atomoxetine",
            # Supplements (normalize variants)
            "fish oil": "omega-3",
            "omega 3": "omega-3",
            "omega-3 fatty acids": "omega-3",
            "fish oils": "omega-3",
            "st. john's wort": "st johns wort",
            "st john's wort": "st johns wort",
            "stjohnswort": "st johns wort",
            "hypericum": "st johns wort",
            "ginkgo biloba": "ginkgo",
            "ginkgo extract": "ginkgo",
            "vitamin e": "vitamin-e",
            "tocopherol": "vitamin-e",
            "coq10": "coenzyme-q10",
            "coenzyme q10": "coenzyme-q10",
            "co-q10": "coenzyme-q10",
            "co q10": "coenzyme-q10",
            "melatonin": "melatonin",
            "magnesium citrate": "magnesium",
            "magnesium oxide": "magnesium",
            "magnesium glycinate": "magnesium",
            "calcium carbonate": "calcium",
            "calcium citrate": "calcium",
            "ferrous sulfate": "iron",
            "ferrous gluconate": "iron",
            "iron supplement": "iron",
            "grapefruit juice": "grapefruit",
            "glucosamine sulfate": "glucosamine",
            "glucosamine chondroitin": "glucosamine",
            "curcumin": "turmeric",
            "curcuma": "turmeric",
            "green tea": "green tea extract",
            "egcg": "green tea extract",
            # Oncology / Immunosuppressants
            "sandimmune": "cyclosporine",
            "neoral": "cyclosporine",
            "prograf": "tacrolimus",
            "imuran": "azathioprine",
            "rheumatrex": "methotrexate",
            "trexall": "methotrexate",
            # Other common
            "zyloprim": "allopurinol",
            "colcrys": "colchicine",
            "zyvox": "linezolid",
            "nardil": "phenelzine",
            "parnate": "tranylcypromine",
            "rifadin": "rifampin",
            "diflucan": "fluconazole",
            "sporanox": "itraconazole",
            "nizoral": "ketoconazole",
            "viagra": "sildenafil",
            "revatio": "sildenafil",
            "cialis": "tadalafil",
            "levitra": "vardenafil",
            "deltasone": "prednisone",
            "decadron": "dexamethasone",
            "solu-medrol": "methylprednisolone",
            "vibramycin": "doxycycline",
            "sumycin": "tetracycline",
            "theo-dur": "theophylline",
            "tegopen": "amoxicillin",
        }
        self._build_entity_index()

    def _build_entity_index(self) -> None:
        """Cache entity lists for exact and typo-tolerant extraction."""
        known_entities: set[str] = set(self.aliases)
        known_entities.update(self.aliases.values())
        for pair in list(DRUG_INTERACTIONS.keys()) + list(SUPPLEMENT_INTERACTIONS.keys()):
            known_entities.update(pair)

        self.known_entities = sorted(known_entities, key=len, reverse=True)
        self.known_entities_by_word_count: dict[int, list[str]] = {}
        for entity in self.known_entities:
            self.known_entities_by_word_count.setdefault(len(entity.split()), []).append(entity)

        self.max_entity_words = max(self.known_entities_by_word_count, default=1)

    def normalize(self, drug: str) -> str:
        """Normalize drug name to canonical form."""
        d = drug.lower().strip()
        # Strip trailing 's' for loose plural matching (e.g. "vitamins")
        return self.aliases.get(d, d)

    def _token_initials_match(self, phrase: str, candidate: str) -> bool:
        """Keep typo recovery conservative by aligning token initials."""
        phrase_tokens = phrase.split()
        candidate_tokens = candidate.split()
        return len(phrase_tokens) == len(candidate_tokens) and all(
            phrase_token[0] == candidate_token[0]
            for phrase_token, candidate_token in zip(phrase_tokens, candidate_tokens)
        )

    def _extract_fuzzy_entities(self, text_lower: str, found: list[str]) -> list[str]:
        """Recover common spelling mistakes after exact extraction."""
        tokens = re.findall(r"[a-z0-9]+", text_lower)
        if not tokens:
            return found

        found_set = set(found)
        seen_windows: set[str] = set()
        for word_count in range(min(self.max_entity_words, len(tokens)), 0, -1):
            cutoff = 0.84 if word_count > 1 else 0.88
            candidates = self.known_entities_by_word_count.get(word_count, [])
            for start in range(len(tokens) - word_count + 1):
                phrase = " ".join(tokens[start:start + word_count])
                if phrase in seen_windows or len(phrase) < 5:
                    continue
                seen_windows.add(phrase)

                matches = difflib.get_close_matches(
                    phrase,
                    candidates,
                    n=1,
                    cutoff=cutoff,
                )
                if not matches:
                    continue

                candidate = matches[0]
                if not self._token_initials_match(phrase, candidate):
                    continue

                normalized = self.normalize(candidate)
                if normalized in found_set:
                    continue

                found.append(normalized)
                found_set.add(normalized)

        return found

    def extract_entities(self, text: str) -> list[str]:
        """
        Rule-based entity extraction.
        Finds drug names mentioned in free text.
        """
        text_lower = text.lower()
        found: list[str] = []
        # Sort by length descending so "st johns wort" matches before "wort"
        for drug in self.known_entities:
            pattern = r'\b' + re.escape(drug) + r'\b'
            if re.search(pattern, text_lower):
                normalized = self.normalize(drug)
                if normalized not in found:
                    found.append(normalized)
        return self._extract_fuzzy_entities(text_lower, found)

    def check_interaction(self, drug1: str, drug2: str) -> InteractionResult:
        """Check interaction between two drug names (will normalize internally)."""
        d1 = self.normalize(drug1)
        d2 = self.normalize(drug2)

        # Try both orderings in drug-drug DB
        if (d1, d2) in DRUG_INTERACTIONS:
            data = DRUG_INTERACTIONS[(d1, d2)]
        elif (d2, d1) in DRUG_INTERACTIONS:
            data = DRUG_INTERACTIONS[(d2, d1)]
        # Try both orderings in supplement DB
        elif (d1, d2) in SUPPLEMENT_INTERACTIONS:
            data = SUPPLEMENT_INTERACTIONS[(d1, d2)]
        elif (d2, d1) in SUPPLEMENT_INTERACTIONS:
            data = SUPPLEMENT_INTERACTIONS[(d2, d1)]
        else:
            return InteractionResult(
                drug1=d1,
                drug2=d2,
                severity="none",
                description="No known interaction.",
                citation="",
            )

        return InteractionResult(
            drug1=d1,
            drug2=d2,
            severity=data["severity"],
            description=data["description"],
            citation=data.get("citation", ""),
            safe_alternative=data.get("safe_alternative"),
        )

    def check_all_interactions(self, drugs: list[str]) -> list[InteractionResult]:
        """Check all pairwise interactions in a drug list."""
        results: list[InteractionResult] = []
        normalized = [self.normalize(d) for d in drugs]
        seen: set[tuple[str, str]] = set()

        for i in range(len(normalized)):
            for j in range(i + 1, len(normalized)):
                pair = (normalized[i], normalized[j])
                if pair in seen:
                    continue
                seen.add(pair)
                r = self.check_interaction(normalized[i], normalized[j])
                if r.severity != "none":
                    results.append(r)

        severity_order = {"severe": 0, "moderate": 1, "mild": 2}
        results.sort(key=lambda x: severity_order.get(x.severity, 3))
        return results

    def detect_cascades(self, drugs: list[str]) -> list[dict]:
        """Detect 3+ drug cascade interactions."""
        if len(drugs) < 3:
            return []

        CASCADE_PATTERNS = [
            {
                "drugs": {"sertraline", "tramadol", "linezolid"},
                "name": "Triple Serotonin Syndrome Risk",
                "severity": "severe",
                "description": (
                    "Three serotonergic agents together dramatically increase serotonin "
                    "syndrome risk. Each pair already interacts; combined risk is "
                    "multiplicative. Seek immediate medical review."
                ),
                "citation": "PMID 26786851",
            },
            {
                "drugs": {"warfarin", "aspirin", "ibuprofen"},
                "name": "Triple Anticoagulant Cascade",
                "severity": "severe",
                "description": (
                    "Warfarin + aspirin + NSAID triples GI bleeding risk. "
                    "Each drug affects coagulation via a different mechanism; "
                    "combined = very high major bleeding risk."
                ),
                "citation": "DrugBank DB01050; PMID 12230232",
            },
            {
                "drugs": {"sertraline", "tramadol", "st johns wort"},
                "name": "Serotonin Cascade (SSRI + Opioid + Supplement)",
                "severity": "severe",
                "description": (
                    "St John's Wort + SSRI + tramadol: all three increase serotonin. "
                    "Life-threatening serotonin syndrome risk."
                ),
                "citation": "DrugBank DB00175; PMID 15580640",
            },
            {
                "drugs": {"fluoxetine", "tramadol", "st johns wort"},
                "name": "Serotonin Cascade (SSRI/Fluoxetine + Opioid + Supplement)",
                "severity": "severe",
                "description": (
                    "Fluoxetine + tramadol + St John's Wort: compounded serotonergic "
                    "load. Fluoxetine also inhibits CYP2D6 altering tramadol metabolism. "
                    "High risk of serotonin syndrome."
                ),
                "citation": "PMID 15580640",
            },
            {
                "drugs": {"atorvastatin", "clarithromycin", "amlodipine"},
                "name": "Statin Level Cascade",
                "severity": "moderate",
                "description": (
                    "Clarithromycin inhibits CYP3A4 → atorvastatin levels rise. "
                    "Amlodipine is a moderate CYP3A4 inhibitor. "
                    "Combined = high statin exposure, myopathy risk."
                ),
                "citation": "DrugBank DB01076",
            },
            {
                "drugs": {"metformin", "alcohol", "contrast"},
                "name": "Lactic Acidosis Cascade",
                "severity": "severe",
                "description": (
                    "Metformin + alcohol + iodinated contrast: all three impair "
                    "renal clearance or mitochondrial function, stacking lactic "
                    "acidosis risk."
                ),
                "citation": "FDA Black Box Warning",
            },
            {
                "drugs": {"warfarin", "aspirin", "st johns wort"},
                "name": "Triple Anticoagulant + Inducer Cascade",
                "severity": "severe",
                "description": (
                    "Warfarin + aspirin already increases bleeding; St John's Wort "
                    "induces warfarin metabolism causing unpredictable INR swings. "
                    "Risk of both thrombosis (low INR) and bleeding (rebound)."
                ),
                "citation": "PMID 10969070; PMID 12230232",
            },
            {
                "drugs": {"simvastatin", "amiodarone", "clarithromycin"},
                "name": "Maximum CYP3A4 Statin Inhibition Cascade",
                "severity": "severe",
                "description": (
                    "Amiodarone + clarithromycin together provide near-complete CYP3A4 "
                    "inhibition; simvastatin plasma levels can rise 30–50x normal. "
                    "Rhabdomyolysis and acute renal failure risk."
                ),
                "citation": "FDA 2011; DrugBank DB01076",
            },
            {
                "drugs": {"lisinopril", "spironolactone", "potassium"},
                "name": "Triple Hyperkalemia Cascade",
                "severity": "severe",
                "description": (
                    "ACE inhibitor + potassium-sparing diuretic + potassium supplement: "
                    "all three raise serum potassium. Combined hyperkalemia can cause "
                    "fatal cardiac arrhythmias."
                ),
                "citation": "DrugBank DB00722",
            },
            {
                "drugs": {"methotrexate", "ibuprofen", "aspirin"},
                "name": "Dual NSAID Methotrexate Toxicity Cascade",
                "severity": "severe",
                "description": (
                    "Two NSAIDs with methotrexate: both reduce methotrexate renal clearance "
                    "via different mechanisms (prostaglandin inhibition + tubular secretion "
                    "competition). Compounded toxicity risk."
                ),
                "citation": "DrugBank DB00563; PMID 4017499",
            },
        ]

        normalized_set = {self.normalize(d) for d in drugs}
        cascades = []
        for pattern in CASCADE_PATTERNS:
            if pattern["drugs"].issubset(normalized_set):
                cascades.append({
                    "name": pattern["name"],
                    "severity": pattern["severity"],
                    "description": pattern["description"],
                    "citation": pattern["citation"],
                    "drugs": sorted(pattern["drugs"]),
                })
        return cascades

    def add_to_profile(self, item: str, category: str, reason: str = "") -> dict:
        """Tool: add medication/supplement to profile."""
        normalized = self.normalize(item)

        for med in self.profile.medications:
            if med["name"] == normalized:
                return {"status": "already_exists", "item": normalized}

        self.profile.medications.append({
            "name": normalized,
            "display_name": item,
            "category": category,
            "reason": reason,
            "added_at": datetime.utcnow().isoformat(),
            "status": "active",
        })

        # Auto-check interactions with existing meds
        existing = [m["name"] for m in self.profile.medications[:-1] if m.get("status") == "active"]
        new_interactions: list[dict] = []
        for existing_med in existing:
            r = self.check_interaction(normalized, existing_med)
            if r.severity != "none":
                new_interactions.append(vars(r))

        return {
            "status": "added",
            "item": normalized,
            "new_interactions": new_interactions,
        }

    def remove_from_profile(self, item: str) -> dict:
        """Tool: mark medication as inactive in profile."""
        normalized = self.normalize(item)
        for med in self.profile.medications:
            if med["name"] == normalized:
                med["status"] = "inactive"
                return {"status": "removed", "item": normalized}
        return {"status": "not_found", "item": normalized}

    def query_profile(self, query: str) -> list[dict]:
        """Tool: query profile medications."""
        query_lower = query.lower()
        if any(kw in query_lower for kw in ("all", "list", "what", "everything", "check")):
            return [m for m in self.profile.medications if m.get("status") == "active"]

        return [
            m for m in self.profile.medications
            if m.get("status") == "active" and (
                query_lower in m["name"] or
                query_lower in m.get("display_name", "").lower() or
                query_lower in m.get("category", "").lower()
            )
        ]

    def process_text(self, text: str) -> dict:
        """
        Main entry point. Process free text, extract drugs, check interactions.
        Returns structured response for WebSocket clients.
        """
        entities = self.extract_entities(text)

        # Merge with active profile drugs
        profile_drugs = [
            m["name"] for m in self.profile.medications if m.get("status") == "active"
        ]
        all_drugs = list(dict.fromkeys(entities + profile_drugs))  # preserve order, deduplicate

        interactions = self.check_all_interactions(all_drugs) if len(all_drugs) > 1 else []
        cascades = self.detect_cascades(all_drugs)

        response_text = self._generate_response(text, entities, interactions, cascades)

        return {
            "type": "analysis",
            "entities_detected": entities,
            "profile_drugs": profile_drugs,
            "interactions": [vars(i) for i in interactions],
            "cascades": cascades,
            "response": response_text,
            "severity_summary": self._severity_summary(interactions, cascades),
        }

    def _severity_summary(self, interactions: list, cascades: list) -> str:
        if not interactions and not cascades:
            return "safe"
        if cascades or any(i.severity == "severe" for i in interactions):
            return "severe"
        if any(i.severity == "moderate" for i in interactions):
            return "moderate"
        return "mild"

    def _generate_response(
        self,
        text: str,
        entities: list[str],
        interactions: list[InteractionResult],
        cascades: list[dict],
    ) -> str:
        if not entities and not self.profile.medications:
            return (
                "I didn't detect any medications in that. "
                "Could you tell me the name of the medication or supplement?"
            )

        if not entities:
            # No new entities but profile exists
            active = [m for m in self.profile.medications if m.get("status") == "active"]
            if not active:
                return "Your medication list is empty. Tell me what you take and I'll check for interactions."
            entities_label = ", ".join(m["name"] for m in active)
        else:
            entities_label = ", ".join(entities)

        if not interactions and not cascades:
            if len(self.profile.medications) <= 1 and len(entities) == 1:
                return (
                    f"Got it, I've noted {entities_label}. No interactions detected with your "
                    "current medications. Everything stays on this device — your health data is yours."
                )
            return (
                f"I reviewed: {entities_label}. "
                "No concerning drug interactions detected. Always check with your pharmacist when adding new medications."
            )

        parts: list[str] = [f"I detected: {entities_label}."]

        for cascade in cascades:
            parts.append(f"ALERT — {cascade['name']}: {cascade['description']}")

        for interaction in interactions[:3]:  # surface top 3
            emoji = {"severe": "SEVERE", "moderate": "WARNING", "mild": "NOTE"}.get(
                interaction.severity, ""
            )
            parts.append(
                f"{emoji}: {interaction.drug1} + {interaction.drug2}: {interaction.description}"
            )
            if interaction.safe_alternative:
                parts.append(f"Consider: {interaction.safe_alternative}")

        if len(interactions) > 3:
            parts.append(
                f"And {len(interactions) - 3} more interaction(s). "
                "Please consult your pharmacist or physician."
            )

        return " ".join(parts)
