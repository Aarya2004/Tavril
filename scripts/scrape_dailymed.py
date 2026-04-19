#!/usr/bin/env python3
"""
DailyMed Drug Interaction Scraper

Fetches drug interaction data from the NIH DailyMed API and stores it in SQLite.
Run this BEFORE the hackathon to populate the database.

Usage:
    python scripts/scrape_dailymed.py
"""

import requests
import xml.etree.ElementTree as ET
import sqlite3
import time
import json
from pathlib import Path

# Top drugs by US prescription volume
TOP_DRUGS = [
    "lisinopril", "metformin", "atorvastatin", "amlodipine",
    "metoprolol", "omeprazole", "simvastatin", "losartan",
    "gabapentin", "hydrochlorothiazide", "sertraline",
    "acetaminophen", "ibuprofen", "aspirin", "warfarin",
    "levothyroxine", "amoxicillin", "azithromycin",
    "alprazolam", "prednisone", "furosemide", "pantoprazole",
    "escitalopram", "rosuvastatin", "tramadol", "clopidogrel",
    "montelukast", "fluoxetine", "trazodone", "duloxetine",
    "bupropion", "carvedilol", "citalopram", "meloxicam",
    "tamsulosin", "albuterol", "pravastatin", "potassium",
    "insulin", "lisinopril-hydrochlorothiazide", "venlafaxine",
    "cyclobenzaprine", "oxycodone", "zolpidem", "hydrocodone",
    "diazepam", "clonazepam", "lorazepam", "propranolol",
    "atenolol", "diltiazem", "verapamil", "digoxin",
    "spironolactone", "finasteride", "sildenafil", "tadalafil",
    "fluticasone", "cetirizine", "loratadine", "diphenhydramine",
    "ranitidine", "famotidine", "sucralfate", "metoclopramide",
    "ondansetron", "promethazine", "hydroxyzine", "buspirone",
    "mirtazapine", "quetiapine", "risperidone", "olanzapine",
    "aripiprazole", "lithium", "valproic acid", "lamotrigine",
    "carbamazepine", "phenytoin", "levetiracetam", "topiramate",
    "sumatriptan", "naproxen", "celecoxib", "diclofenac",
    "morphine", "fentanyl", "methadone", "buprenorphine",
    "naloxone", "naltrexone", "methylphenidate", "amphetamine",
    "atomoxetine", "modafinil", "doxycycline", "ciprofloxacin",
    "levofloxacin", "trimethoprim", "nitrofurantoin", "metronidazole",
    "clindamycin", "fluconazole", "acyclovir", "valacyclovir"
]

BASE_URL = "https://dailymed.nlm.nih.gov/dailymed/services/v2"
DB_PATH = Path(__file__).parent.parent / "data" / "tavril.db"

def init_database():
    """Initialize SQLite database with required tables."""
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(DB_PATH))
    c = conn.cursor()

    c.execute("""
        CREATE TABLE IF NOT EXISTS drug_interactions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            drug_name TEXT NOT NULL,
            interaction_text TEXT,
            warnings_text TEXT,
            contraindications_text TEXT,
            source_url TEXT,
            set_id TEXT,
            scraped_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)

    c.execute("""
        CREATE INDEX IF NOT EXISTS idx_drug_name ON drug_interactions(drug_name)
    """)

    conn.commit()
    return conn

def get_spl_setid(drug_name: str) -> str | None:
    """Get the SPL set ID for a drug from DailyMed."""
    try:
        resp = requests.get(
            f"{BASE_URL}/spls.json",
            params={"drug_name": drug_name, "page": 1, "pagesize": 1},
            timeout=10
        )
        resp.raise_for_status()
        data = resp.json()

        if data.get("data"):
            return data["data"][0]["setid"]
        return None
    except Exception as e:
        print(f"  Error getting setid for {drug_name}: {e}")
        return None

def extract_section_text(root: ET.Element, loinc_code: str) -> str | None:
    """Extract text from a specific section of the SPL XML by LOINC code."""
    ns = {"hl7": "urn:hl7-org:v3"}

    for section in root.iter("{urn:hl7-org:v3}section"):
        code = section.find("hl7:code", ns)
        if code is not None and code.get("code") == loinc_code:
            texts = section.itertext()
            return " ".join(t.strip() for t in texts if t.strip())

    return None

def scrape_drug(drug_name: str, conn: sqlite3.Connection) -> bool:
    """Scrape interaction data for a single drug."""
    print(f"Processing: {drug_name}")

    # Check if already scraped
    c = conn.cursor()
    c.execute("SELECT 1 FROM drug_interactions WHERE drug_name = ?", (drug_name,))
    if c.fetchone():
        print(f"  Already scraped, skipping")
        return True

    # Get SPL set ID
    set_id = get_spl_setid(drug_name)
    if not set_id:
        print(f"  No SPL found")
        return False

    # Get full label XML
    try:
        xml_resp = requests.get(f"{BASE_URL}/spls/{set_id}.xml", timeout=30)
        xml_resp.raise_for_status()
        root = ET.fromstring(xml_resp.content)
    except Exception as e:
        print(f"  Error fetching XML: {e}")
        return False

    # Extract relevant sections
    # LOINC codes:
    # 34073-7 = DRUG INTERACTIONS
    # 34071-1 = WARNINGS
    # 34070-3 = CONTRAINDICATIONS

    interaction_text = extract_section_text(root, "34073-7")
    warnings_text = extract_section_text(root, "34071-1")
    contraindications_text = extract_section_text(root, "34070-3")

    if not any([interaction_text, warnings_text, contraindications_text]):
        print(f"  No relevant sections found")
        return False

    # Store in database
    source_url = f"https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid={set_id}"

    c.execute("""
        INSERT INTO drug_interactions
        (drug_name, interaction_text, warnings_text, contraindications_text, source_url, set_id)
        VALUES (?, ?, ?, ?, ?, ?)
    """, (drug_name, interaction_text, warnings_text, contraindications_text, source_url, set_id))

    conn.commit()
    print(f"  ✓ Saved ({len(interaction_text or '')} chars interactions)")
    return True

def main():
    print("=" * 60)
    print("Tavril DailyMed Scraper")
    print("=" * 60)
    print(f"Database: {DB_PATH}")
    print(f"Drugs to scrape: {len(TOP_DRUGS)}")
    print()

    conn = init_database()

    success_count = 0
    fail_count = 0

    for i, drug in enumerate(TOP_DRUGS, 1):
        print(f"[{i}/{len(TOP_DRUGS)}] ", end="")

        if scrape_drug(drug, conn):
            success_count += 1
        else:
            fail_count += 1

        # Be polite to the API
        time.sleep(0.5)

    print()
    print("=" * 60)
    print(f"Complete! Success: {success_count}, Failed: {fail_count}")
    print("=" * 60)

    # Print summary
    c = conn.cursor()
    c.execute("SELECT COUNT(*) FROM drug_interactions")
    total = c.fetchone()[0]
    print(f"Total drugs in database: {total}")

    conn.close()

if __name__ == "__main__":
    main()
