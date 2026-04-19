#!/usr/bin/env python3
"""
Fetch additional drug interaction data from public sources.

Sources:
1. PDDI Datasets (University of Pittsburgh) - Multiple curated datasets
2. Stanford BioSNAP - Drug-drug interaction network
3. OpenFDA - Adverse event reports (real-world data)

Run after scrape_dailymed.py to augment the database.
"""

import requests
import sqlite3
import json
import csv
import io
from pathlib import Path
from typing import Optional

DB_PATH = Path(__file__).parent.parent / "data" / "tavril.db"

# URLs for public datasets (verified paths from GitHub)
PDDI_DATASETS = {
    "oncHigh": "https://raw.githubusercontent.com/dbmi-pitt/public-PDDI-analysis/master/PDDI-Datasets/ONC-High-Priority/ONC_High_Priority_Mapped.csv",
    "drugbank": "https://raw.githubusercontent.com/dbmi-pitt/public-PDDI-analysis/master/PDDI-Datasets/DrugBank/drugbank4-DDIs-commaDelimeter.csv",
}


def init_additional_tables(conn: sqlite3.Connection):
    """Create tables for additional data sources."""
    c = conn.cursor()

    c.execute("""
        CREATE TABLE IF NOT EXISTS pddi_interactions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            source TEXT NOT NULL,
            drug1 TEXT NOT NULL,
            drug2 TEXT NOT NULL,
            severity TEXT,
            description TEXT,
            evidence_level TEXT,
            mechanism TEXT,
            clinical_consequence TEXT,
            management TEXT,
            scraped_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)

    c.execute("""
        CREATE TABLE IF NOT EXISTS openfda_events (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            drug1 TEXT NOT NULL,
            drug2 TEXT NOT NULL,
            reaction TEXT,
            outcome TEXT,
            report_count INTEGER,
            serious_count INTEGER,
            scraped_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)

    c.execute("CREATE INDEX IF NOT EXISTS idx_pddi_drug1 ON pddi_interactions(drug1)")
    c.execute("CREATE INDEX IF NOT EXISTS idx_pddi_drug2 ON pddi_interactions(drug2)")
    c.execute("CREATE INDEX IF NOT EXISTS idx_openfda_drugs ON openfda_events(drug1, drug2)")

    conn.commit()


def fetch_pddi_dataset(name: str, url: str, conn: sqlite3.Connection) -> int:
    """Fetch a PDDI dataset from GitHub."""
    print(f"Fetching {name}...")

    try:
        resp = requests.get(url, timeout=30)
        resp.raise_for_status()
    except Exception as e:
        print(f"  Error fetching {name}: {e}")
        return 0

    content = resp.text.strip()
    c = conn.cursor()
    count = 0

    # Handle different file formats
    if name == "oncHigh":
        # Dollar-delimited, no header: Drug1$DB_ID$Drug2$DB_ID$
        for line in content.split('\n'):
            line = line.strip().lstrip('\ufeff')  # Remove BOM
            if not line:
                continue
            parts = line.split('$')
            if len(parts) >= 3:
                drug1 = parts[0].strip()
                drug2 = parts[2].strip()
                if drug1 and drug2:
                    c.execute("""
                        SELECT 1 FROM pddi_interactions
                        WHERE source = ? AND LOWER(drug1) = LOWER(?) AND LOWER(drug2) = LOWER(?)
                    """, (name, drug1, drug2))
                    if not c.fetchone():
                        c.execute("""
                            INSERT INTO pddi_interactions (source, drug1, drug2, severity, description)
                            VALUES (?, ?, ?, 'HIGH', 'ONC High Priority - QT prolongation risk')
                        """, (name, drug1, drug2))
                        count += 1

    elif name == "drugbank":
        # CSV with headers: object_drugbank, object, precipitant_drugbank, precipitant
        reader = csv.DictReader(io.StringIO(content))
        for row in reader:
            drug1 = row.get("object", "").strip()
            drug2 = row.get("precipitant", "").strip()
            if drug1 and drug2:
                c.execute("""
                    SELECT 1 FROM pddi_interactions
                    WHERE source = ? AND LOWER(drug1) = LOWER(?) AND LOWER(drug2) = LOWER(?)
                """, (name, drug1, drug2))
                if not c.fetchone():
                    c.execute("""
                        INSERT INTO pddi_interactions (source, drug1, drug2, severity, description)
                        VALUES (?, ?, ?, 'UNKNOWN', 'DrugBank documented interaction')
                    """, (name, drug1, drug2))
                    count += 1

    else:
        # Generic CSV/TSV parsing
        delimiter = '\t' if url.endswith('.tsv') else ','
        reader = csv.DictReader(io.StringIO(content), delimiter=delimiter)

        for row in reader:
            drug1 = row.get("Drug_1_Name") or row.get("drug1") or row.get("Drug1") or row.get("object", "")
            drug2 = row.get("Drug_2_Name") or row.get("drug2") or row.get("Drug2") or row.get("precipitant", "")
            severity = row.get("Severity") or row.get("severity") or ""
            description = row.get("Description") or row.get("description") or ""

            if not drug1 or not drug2:
                continue

            c.execute("""
                SELECT 1 FROM pddi_interactions
                WHERE source = ? AND LOWER(drug1) = LOWER(?) AND LOWER(drug2) = LOWER(?)
            """, (name, drug1, drug2))

            if c.fetchone():
                continue

            c.execute("""
                INSERT INTO pddi_interactions (source, drug1, drug2, severity, description)
                VALUES (?, ?, ?, ?, ?)
            """, (name, drug1, drug2, severity or 'UNKNOWN', description))
            count += 1

    conn.commit()
    print(f"  ✓ Added {count} interactions from {name}")
    return count


def fetch_openfda_interactions(drug_pairs: list, conn: sqlite3.Connection) -> int:
    """Fetch real-world adverse event data from OpenFDA."""
    print("Fetching OpenFDA adverse events...")

    c = conn.cursor()
    count = 0
    base_url = "https://api.fda.gov/drug/event.json"

    for drug1, drug2 in drug_pairs:
        # Check if we already have this pair
        c.execute("""
            SELECT 1 FROM openfda_events
            WHERE LOWER(drug1) = LOWER(?) AND LOWER(drug2) = LOWER(?)
        """, (drug1, drug2))

        if c.fetchone():
            continue

        # Query OpenFDA
        query = f'patient.drug.openfda.generic_name:"{drug1}"+AND+patient.drug.openfda.generic_name:"{drug2}"'
        try:
            resp = requests.get(
                base_url,
                params={"search": query, "count": "patient.reaction.reactionmeddrapt.exact", "limit": 5},
                timeout=10
            )

            if resp.status_code == 200:
                data = resp.json()
                results = data.get("results", [])

                if results:
                    # Get top reaction
                    top_reaction = results[0].get("term", "Unknown")
                    total_count = sum(r.get("count", 0) for r in results)

                    c.execute("""
                        INSERT INTO openfda_events
                        (drug1, drug2, reaction, report_count)
                        VALUES (?, ?, ?, ?)
                    """, (drug1, drug2, top_reaction, total_count))
                    count += 1

        except Exception as e:
            # OpenFDA can be flaky, continue on error
            pass

        # Be polite
        import time
        time.sleep(0.2)

    conn.commit()
    print(f"  ✓ Added {count} OpenFDA event records")
    return count


def export_combined_json(conn: sqlite3.Connection):
    """Export all interactions to a combined JSON file for the app."""
    c = conn.cursor()

    # Get all interactions from all sources
    c.execute("""
        SELECT
            'dailymed' as source,
            drug_name as drug1,
            '' as drug2,
            'UNKNOWN' as severity,
            interaction_text as description
        FROM drug_interactions
        WHERE interaction_text IS NOT NULL AND interaction_text != ''

        UNION ALL

        SELECT
            source,
            drug1,
            drug2,
            COALESCE(severity, 'UNKNOWN') as severity,
            COALESCE(description, '') as description
        FROM pddi_interactions
    """)

    interactions = []
    for row in c.fetchall():
        interactions.append({
            "source": row[0],
            "drug1": row[1],
            "drug2": row[2],
            "severity": row[3],
            "description": row[4][:500] if row[4] else ""  # Truncate long descriptions
        })

    output_path = DB_PATH.parent / "all_interactions.json"
    with open(output_path, "w") as f:
        json.dump({"interactions": interactions, "count": len(interactions)}, f, indent=2)

    print(f"\nExported {len(interactions)} interactions to {output_path}")


def main():
    print("=" * 60)
    print("Tavril Additional Data Sources")
    print("=" * 60)

    conn = sqlite3.connect(str(DB_PATH))
    init_additional_tables(conn)

    total = 0

    # Fetch PDDI datasets
    for name, url in PDDI_DATASETS.items():
        total += fetch_pddi_dataset(name, url, conn)

    # Fetch OpenFDA data for known high-risk pairs
    high_risk_pairs = [
        ("warfarin", "aspirin"),
        ("warfarin", "ibuprofen"),
        ("lisinopril", "ibuprofen"),
        ("metformin", "alcohol"),
        ("simvastatin", "amiodarone"),
        ("clopidogrel", "omeprazole"),
        ("fluoxetine", "tramadol"),
        ("sertraline", "tramadol"),
        ("lithium", "ibuprofen"),
        ("methotrexate", "ibuprofen"),
    ]
    total += fetch_openfda_interactions(high_risk_pairs, conn)

    # Export combined data
    export_combined_json(conn)

    print()
    print("=" * 60)
    print(f"Total new interactions added: {total}")
    print("=" * 60)

    # Summary stats
    c = conn.cursor()
    c.execute("SELECT COUNT(*) FROM drug_interactions")
    dailymed_count = c.fetchone()[0]
    c.execute("SELECT COUNT(*) FROM pddi_interactions")
    pddi_count = c.fetchone()[0]
    c.execute("SELECT COUNT(*) FROM openfda_events")
    openfda_count = c.fetchone()[0]

    print(f"\nDatabase summary:")
    print(f"  DailyMed drugs: {dailymed_count}")
    print(f"  PDDI interactions: {pddi_count}")
    print(f"  OpenFDA events: {openfda_count}")

    conn.close()


if __name__ == "__main__":
    main()
