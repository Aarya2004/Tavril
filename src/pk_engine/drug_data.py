"""Drug pharmacokinetic data from AARYA_BUILD_SPEC."""

DRUG_PK_DATA = {
    "ibuprofen": {
        "half_life_hours": 2.0,
        "tmax_hours": 1.5,
        "cyp_enzymes": ["CYP2C9"],
        "protein_binding": 0.99,
        "typical_dose_mg": 400,
        "mechanism": "COX-1/COX-2 inhibitor",
        "category": "NSAID"
    },
    "lisinopril": {
        "half_life_hours": 12.0,
        "tmax_hours": 7.0,
        "cyp_enzymes": [],  # renally cleared, no CYP
        "protein_binding": 0.0,
        "typical_dose_mg": 10,
        "mechanism": "ACE inhibitor",
        "category": "antihypertensive"
    },
    "atorvastatin": {
        "half_life_hours": 14.0,
        "tmax_hours": 1.5,
        "cyp_enzymes": ["CYP3A4"],
        "protein_binding": 0.98,
        "typical_dose_mg": 20,
        "mechanism": "HMG-CoA reductase inhibitor",
        "category": "statin"
    },
    "sertraline": {
        "half_life_hours": 26.0,
        "tmax_hours": 6.0,
        "cyp_enzymes": ["CYP2B6", "CYP2C9", "CYP2C19", "CYP2D6", "CYP3A4"],
        "protein_binding": 0.98,
        "typical_dose_mg": 50,
        "mechanism": "SSRI",
        "category": "antidepressant"
    },
    "aspirin": {
        "half_life_hours": 0.25,  # 15-20 min
        "tmax_hours": 0.5,
        "cyp_enzymes": ["CYP2C9"],
        "protein_binding": 0.80,
        "typical_dose_mg": 81,
        "mechanism": "COX inhibitor (irreversible)",
        "category": "antiplatelet"
    },
    "warfarin": {
        "half_life_hours": 40.0,
        "tmax_hours": 4.0,
        "cyp_enzymes": ["CYP2C9", "CYP3A4", "CYP1A2"],
        "protein_binding": 0.99,
        "typical_dose_mg": 5,
        "mechanism": "Vitamin K antagonist",
        "category": "anticoagulant"
    },
    "grapefruit": {
        "half_life_hours": 12.0,  # CYP3A4 inhibition duration
        "tmax_hours": 1.0,
        "cyp_enzymes": ["CYP3A4"],  # Potent inhibitor
        "protein_binding": 0.0,
        "typical_dose_mg": 200,  # ~1 glass juice
        "mechanism": "CYP3A4 inhibitor (furanocoumarins)",
        "category": "food"
    },
    "st_johns_wort": {
        "half_life_hours": 24.0,
        "tmax_hours": 5.0,
        "cyp_enzymes": ["CYP3A4", "CYP2C9"],  # Inducer, increases metabolism
        "protein_binding": 0.50,
        "typical_dose_mg": 300,
        "mechanism": "CYP inducer + serotonin reuptake",
        "category": "supplement"
    },
    "acetaminophen": {
        "half_life_hours": 2.5,
        "tmax_hours": 1.0,
        "cyp_enzymes": ["CYP2E1", "CYP1A2"],
        "protein_binding": 0.25,
        "typical_dose_mg": 500,
        "mechanism": "COX inhibitor (central)",
        "category": "analgesic"
    },
    "simvastatin": {
        "half_life_hours": 3.0,
        "tmax_hours": 1.5,
        "cyp_enzymes": ["CYP3A4"],
        "protein_binding": 0.95,
        "typical_dose_mg": 20,
        "mechanism": "HMG-CoA reductase inhibitor",
        "category": "statin"
    },
    "fish_oil": {
        "half_life_hours": 48.0,
        "tmax_hours": 6.0,
        "cyp_enzymes": [],
        "protein_binding": 0.99,
        "typical_dose_mg": 1000,
        "mechanism": "Omega-3 fatty acids (antiplatelet effect)",
        "category": "supplement"
    }
}
