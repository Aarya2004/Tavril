#!/usr/bin/env python3
"""
Import Kaggle food-drug interaction dataset into SQLite.
Source: https://www.kaggle.com/datasets/shayanhusain/drug-food-interactions-dataset
"""

import json
import sqlite3
import re
from pathlib import Path

DB_PATH = Path(__file__).parent.parent / "data" / "tavril.db"
KAGGLE_DATA = Path(__file__).parent.parent / "data" / "kaggle_food_drug.json"

# Common food/supplement keywords to extract
FOOD_KEYWORDS = [
    'grapefruit', 'alcohol', 'caffeine', 'coffee', 'tea', 'dairy', 'milk',
    'calcium', 'iron', 'potassium', 'vitamin k', 'leafy greens', 'spinach',
    'kale', 'broccoli', 'garlic', 'ginger', 'ginkgo', 'ginseng', 'licorice',
    'tyramine', 'cheese', 'wine', 'beer', 'chocolate', 'banana', 'orange',
    'pomegranate', 'cranberry', 'soy', 'fiber', 'antacids', 'charcoal',
    'st. john', "st john's wort", 'echinacea', 'kava', 'valerian',
    'fish oil', 'omega-3', 'vitamin e', 'vitamin c', 'multivitamin',
    'magnesium', 'zinc', 'turmeric', 'chamomile', 'green tea'
]


def init_food_table(conn: sqlite3.Connection):
    """Create food-drug interactions table."""
    c = conn.cursor()
    c.execute("""
        CREATE TABLE IF NOT EXISTS food_drug_interactions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            drug_name TEXT NOT NULL,
            food_item TEXT NOT NULL,
            interaction_text TEXT,
            severity TEXT DEFAULT 'UNKNOWN',
            source TEXT DEFAULT 'kaggle_drugbank',
            scraped_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)
    c.execute("CREATE INDEX IF NOT EXISTS idx_food_drug ON food_drug_interactions(drug_name)")
    c.execute("CREATE INDEX IF NOT EXISTS idx_food_item ON food_drug_interactions(food_item)")
    conn.commit()


def extract_food_items(interaction_text: str) -> list[str]:
    """Extract specific food items from interaction text."""
    text_lower = interaction_text.lower()
    found = []

    for keyword in FOOD_KEYWORDS:
        if keyword in text_lower:
            found.append(keyword)

    # Special handling for common patterns
    if 'high-fat' in text_lower or 'fatty food' in text_lower:
        found.append('high-fat foods')
    if 'empty stomach' in text_lower or 'without food' in text_lower:
        found.append('food (general)')
    if 'anticoagulant' in text_lower or 'blood thin' in text_lower:
        found.append('anticoagulant herbs')

    return list(set(found)) if found else ['food (general)']


def determine_severity(text: str) -> str:
    """Estimate severity from interaction text."""
    text_lower = text.lower()

    major_keywords = [
        'avoid', 'do not', 'contraindicated', 'dangerous', 'severe',
        'life-threatening', 'fatal', 'serious', 'significant', 'major'
    ]
    moderate_keywords = [
        'caution', 'monitor', 'may', 'can', 'reduce', 'increase',
        'limit', 'moderate'
    ]

    for kw in major_keywords:
        if kw in text_lower:
            return 'MAJOR'

    for kw in moderate_keywords:
        if kw in text_lower:
            return 'MODERATE'

    return 'MINOR'


def main():
    print("=" * 60)
    print("Importing Kaggle Food-Drug Interactions")
    print("=" * 60)

    if not KAGGLE_DATA.exists():
        print(f"Error: {KAGGLE_DATA} not found")
        return

    with open(KAGGLE_DATA) as f:
        data = json.load(f)

    print(f"Loaded {len(data)} drugs from Kaggle dataset")

    conn = sqlite3.connect(str(DB_PATH))
    init_food_table(conn)

    c = conn.cursor()
    count = 0
    drugs_with_interactions = 0

    for drug in data:
        drug_name = drug.get('name', '')
        interactions = drug.get('food_interactions', [])

        if not drug_name or not interactions:
            continue

        drugs_with_interactions += 1

        for interaction_text in interactions:
            if not interaction_text or len(interaction_text) < 10:
                continue

            food_items = extract_food_items(interaction_text)
            severity = determine_severity(interaction_text)

            for food_item in food_items:
                # Check if already exists
                c.execute("""
                    SELECT 1 FROM food_drug_interactions
                    WHERE LOWER(drug_name) = LOWER(?) AND LOWER(food_item) = LOWER(?)
                """, (drug_name, food_item))

                if c.fetchone():
                    continue

                c.execute("""
                    INSERT INTO food_drug_interactions
                    (drug_name, food_item, interaction_text, severity)
                    VALUES (?, ?, ?, ?)
                """, (drug_name, food_item, interaction_text[:1000], severity))
                count += 1

    conn.commit()

    print(f"\n✓ Imported {count} food-drug interaction records")
    print(f"  From {drugs_with_interactions} drugs with food interactions")

    # Summary stats
    c.execute("SELECT COUNT(*) FROM food_drug_interactions")
    total = c.fetchone()[0]
    c.execute("SELECT COUNT(DISTINCT drug_name) FROM food_drug_interactions")
    unique_drugs = c.fetchone()[0]
    c.execute("SELECT COUNT(DISTINCT food_item) FROM food_drug_interactions")
    unique_foods = c.fetchone()[0]

    print(f"\nDatabase summary:")
    print(f"  Total food-drug records: {total}")
    print(f"  Unique drugs: {unique_drugs}")
    print(f"  Unique food items: {unique_foods}")

    # Show severity breakdown
    c.execute("""
        SELECT severity, COUNT(*) as cnt
        FROM food_drug_interactions
        GROUP BY severity
        ORDER BY cnt DESC
    """)
    print(f"\nSeverity breakdown:")
    for row in c.fetchall():
        print(f"  {row[0]}: {row[1]}")

    conn.close()


if __name__ == "__main__":
    main()
