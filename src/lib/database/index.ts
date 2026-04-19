import * as SQLite from "expo-sqlite";
import {
  DrugInteraction,
  FoodDrugInteraction,
  HealthProfile,
  VoiceMetrics,
} from "../../types";
import {
  DEMO_USER_PROFILE,
  DRUG_INTERACTIONS,
  ENTITY_ALIASES,
  FOOD_INTERACTIONS,
} from "./data";

let db: SQLite.SQLiteDatabase | null = null;
let dbInitPromise: Promise<void> | null = null;

function cleanEntityName(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^\w\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeEntityName(value: string): string {
  const cleaned = cleanEntityName(value);
  return ENTITY_ALIASES[cleaned] || cleaned;
}

function namesMatch(input: string, canonicalTarget: string): boolean {
  const normalizedInput = normalizeEntityName(input);
  const normalizedTarget = normalizeEntityName(canonicalTarget);

  return (
    normalizedInput === normalizedTarget ||
    normalizedInput.includes(normalizedTarget) ||
    normalizedTarget.includes(normalizedInput)
  );
}

function buildDrugPairKey(drug1: string, drug2: string): string {
  return [normalizeEntityName(drug1), normalizeEntityName(drug2)]
    .sort()
    .join("::");
}

function buildFoodPairKey(food: string, drug: string): string {
  return `${normalizeEntityName(food)}::${normalizeEntityName(drug)}`;
}

const DRUG_INTERACTION_INDEX = new Map(
  DRUG_INTERACTIONS.map((interaction) => [
    buildDrugPairKey(interaction.drug1, interaction.drug2),
    interaction,
  ]),
);

const FOOD_INTERACTION_INDEX = new Map(
  FOOD_INTERACTIONS.map((interaction) => [
    buildFoodPairKey(interaction.food, interaction.drug),
    interaction,
  ]),
);

export async function initDatabase(): Promise<void> {
  if (dbInitPromise) return dbInitPromise;
  dbInitPromise = (async () => {
    try {
      db = await SQLite.openDatabaseAsync("tavril.db");
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS health_profiles (
          user_id TEXT PRIMARY KEY,
          data TEXT NOT NULL,
          created_at TEXT DEFAULT CURRENT_TIMESTAMP,
          updated_at TEXT DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS voice_metrics (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id TEXT NOT NULL,
          timestamp INTEGER NOT NULL,
          speaking_rate REAL,
          pitch_mean REAL,
          pitch_variability REAL,
          energy REAL,
          pause_duration REAL,
          FOREIGN KEY (user_id) REFERENCES health_profiles(user_id)
        );

        CREATE TABLE IF NOT EXISTS conversation_history (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id TEXT NOT NULL,
          role TEXT NOT NULL,
          content TEXT NOT NULL,
          function_calls TEXT,
          timestamp INTEGER NOT NULL,
          FOREIGN KEY (user_id) REFERENCES health_profiles(user_id)
        );

        CREATE INDEX IF NOT EXISTS idx_voice_metrics_user ON voice_metrics(user_id);
        CREATE INDEX IF NOT EXISTS idx_conversation_user ON conversation_history(user_id);
      `);
    } catch (err) {
      dbInitPromise = null;
      db = null;
      throw err;
    }
  })();
  return dbInitPromise;
}

export async function getHealthProfile(
  userId: string,
): Promise<HealthProfile | null> {
  if (!db) await initDatabase();

  const result = await db!.getFirstAsync<{ data: string }>(
    "SELECT data FROM health_profiles WHERE user_id = ?",
    [userId],
  );

  if (result) {
    return JSON.parse(result.data);
  }
  return null;
}

export async function saveHealthProfile(profile: HealthProfile): Promise<void> {
  if (!db) await initDatabase();

  const data = JSON.stringify(profile);
  await db!.runAsync(
    `INSERT OR REPLACE INTO health_profiles (user_id, data, updated_at)
     VALUES (?, ?, CURRENT_TIMESTAMP)`,
    [profile.userId, data],
  );
}

export async function saveVoiceMetrics(
  userId: string,
  metrics: VoiceMetrics,
): Promise<void> {
  if (!db) await initDatabase();

  await db!.runAsync(
    `INSERT INTO voice_metrics (user_id, timestamp, speaking_rate, pitch_mean, pitch_variability, energy, pause_duration)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      userId,
      metrics.timestamp,
      metrics.speakingRate,
      metrics.pitchMean,
      metrics.pitchVariability,
      metrics.energy,
      metrics.pauseDuration,
    ],
  );
}

export async function getVoiceMetricsHistory(
  userId: string,
  limit: number = 100,
): Promise<VoiceMetrics[]> {
  if (!db) await initDatabase();

  const results = await db!.getAllAsync<{
    timestamp: number;
    speaking_rate: number;
    pitch_mean: number;
    pitch_variability: number;
    energy: number;
    pause_duration: number;
  }>(
    "SELECT * FROM voice_metrics WHERE user_id = ? ORDER BY timestamp DESC LIMIT ?",
    [userId, limit],
  );

  return results.map(
    (r: {
      timestamp: number;
      speaking_rate: number;
      pitch_mean: number;
      pitch_variability: number;
      energy: number;
      pause_duration: number;
    }) => ({
      timestamp: r.timestamp,
      speakingRate: r.speaking_rate,
      pitchMean: r.pitch_mean,
      pitchVariability: r.pitch_variability,
      energy: r.energy,
      pauseDuration: r.pause_duration,
    }),
  );
}

export function queryDrugInteractions(
  drug1: string,
  drug2: string,
): DrugInteraction | null {
  return DRUG_INTERACTION_INDEX.get(buildDrugPairKey(drug1, drug2)) || null;
}

export function queryFoodInteractions(
  food: string,
  drug: string,
): FoodDrugInteraction | null {
  return FOOD_INTERACTION_INDEX.get(buildFoodPairKey(food, drug)) || null;
}

export function getAllInteractionsForDrug(drugName: string): DrugInteraction[] {
  return DRUG_INTERACTIONS.filter(
    (interaction) =>
      namesMatch(drugName, interaction.drug1) ||
      namesMatch(drugName, interaction.drug2),
  );
}

export function getAllFoodInteractionsForDrug(
  drugName: string,
): FoodDrugInteraction[] {
  return FOOD_INTERACTIONS.filter((interaction) =>
    namesMatch(drugName, interaction.drug),
  );
}

export function getInteractionDatabaseStats(): {
  drugInteractions: number;
  foodInteractions: number;
  totalInteractions: number;
} {
  return {
    drugInteractions: DRUG_INTERACTIONS.length,
    foodInteractions: FOOD_INTERACTIONS.length,
    totalInteractions: DRUG_INTERACTIONS.length + FOOD_INTERACTIONS.length,
  };
}

export interface PDDIInteraction {
  source: string;
  drug1: string;
  drug2: string;
  severity: string;
  description: string;
}

export async function queryPDDIInteractions(
  drug1: string,
  drug2: string,
): Promise<PDDIInteraction[]> {
  if (!db) await initDatabase();

  const d1 = normalizeEntityName(drug1);
  const d2 = normalizeEntityName(drug2);

  try {
    const results = await db!.getAllAsync<{
      source: string;
      drug1: string;
      drug2: string;
      severity: string;
      description: string;
    }>(
      `
      SELECT source, drug1, drug2, severity, description
      FROM pddi_interactions
      WHERE (LOWER(drug1) LIKE ? AND LOWER(drug2) LIKE ?)
         OR (LOWER(drug1) LIKE ? AND LOWER(drug2) LIKE ?)
      LIMIT 10
    `,
      [`%${d1}%`, `%${d2}%`, `%${d2}%`, `%${d1}%`],
    );

    return results;
  } catch {
    return [];
  }
}

export async function checkPDDIInteractionExists(
  drug1: string,
  drug2: string,
): Promise<boolean> {
  const results = await queryPDDIInteractions(drug1, drug2);
  return results.length > 0;
}

export interface KaggleFoodDrugInteraction {
  drugName: string;
  foodItem: string;
  interactionText: string;
  severity: string;
}

export async function queryKaggleFoodDrugInteractions(
  food: string,
  drug: string,
): Promise<KaggleFoodDrugInteraction[]> {
  if (!db) await initDatabase();

  const foodLower = normalizeEntityName(food);
  const drugLower = normalizeEntityName(drug);

  try {
    const results = await db!.getAllAsync<{
      drug_name: string;
      food_item: string;
      interaction_text: string;
      severity: string;
    }>(
      `
      SELECT drug_name, food_item, interaction_text, severity
      FROM food_drug_interactions
      WHERE LOWER(food_item) LIKE ? AND LOWER(drug_name) LIKE ?
      LIMIT 10
    `,
      [`%${foodLower}%`, `%${drugLower}%`],
    );

    return results.map(
      (r: {
        drug_name: string;
        food_item: string;
        interaction_text: string;
        severity: string;
      }) => ({
        drugName: r.drug_name,
        foodItem: r.food_item,
        interactionText: r.interaction_text,
        severity: r.severity,
      }),
    );
  } catch {
    return [];
  }
}

export async function seedDemoData(): Promise<void> {
  const existingProfile = await getHealthProfile(DEMO_USER_PROFILE.userId);
  if (!existingProfile) {
    await saveHealthProfile({
      userId: DEMO_USER_PROFILE.userId,
      medications: DEMO_USER_PROFILE.medications,
      supplements: DEMO_USER_PROFILE.supplements,
      foods: DEMO_USER_PROFILE.foods,
      conditions: DEMO_USER_PROFILE.conditions,
      allergies: DEMO_USER_PROFILE.allergies,
      lastUpdated: DEMO_USER_PROFILE.lastUpdated,
    });

    // Seed some historical voice metrics
    const now = Date.now();
    const baseMetrics = DEMO_USER_PROFILE.voiceBaseline;
    for (let i = 0; i < 21; i++) {
      await saveVoiceMetrics(DEMO_USER_PROFILE.userId, {
        timestamp: now - i * 24 * 60 * 60 * 1000,
        speakingRate: baseMetrics.avgSpeakingRate + (Math.random() - 0.5) * 20,
        pitchMean: baseMetrics.avgPitch + (Math.random() - 0.5) * 15,
        pitchVariability: 12 + (Math.random() - 0.5) * 4,
        energy: baseMetrics.avgEnergy + (Math.random() - 0.5) * 0.1,
        pauseDuration: 0.3 + Math.random() * 0.2,
      });
    }
  }
}
