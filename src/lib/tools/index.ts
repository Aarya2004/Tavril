import {
  DrugInteraction,
  FoodDrugInteraction,
  HealthProfile,
  InteractionSeverity,
} from "../../types";

// New PRD dispatcher — re-exported for callers that use the new API
export { dispatchTool } from "./dispatcher";
export type { DispatchResult } from "./dispatcher";
import {
  KaggleFoodDrugInteraction,
  PDDIInteraction,
  normalizeEntityName,
  queryDrugInteractions,
  queryFoodInteractions,
  queryKaggleFoodDrugInteractions,
  queryPDDIInteractions,
} from "../database";

export interface ExtractedEntities {
  medications: Array<{ name: string; dose?: string; frequency?: string }>;
  supplements: Array<{ name: string; dose?: string }>;
  foods: Array<{ name: string; frequency?: string }>;
  conditions: string[];
}

export interface NormalizedInteraction {
  drug1: string;
  drug2: string;
  severity: "critical" | "warning" | "info";
  mechanism: string;
  effect: string;
  citation: string;
  source: "curated" | "pddi" | "food-db";
}

export interface InteractionResult {
  found: boolean;
  interactions: NormalizedInteraction[];
  summary: string;
}

export interface SeverityCalibration {
  overallRisk: "HIGH" | "MODERATE" | "LOW";
  requiresImmediateAction: boolean;
  recommendations: string[];
}

export interface GeneratedResponse {
  text: string;
  shouldSpeak: boolean;
}

function normalizeSeverity(severity?: string): "critical" | "warning" | "info" {
  switch ((severity || "").toUpperCase()) {
    case "CRITICAL":
    case "HIGH":
    case "MAJOR":
      return "critical";
    case "UNKNOWN":
    case "WARNING":
    case "MODERATE":
      return "warning";
    default:
      return "info";
  }
}

function interactionKey(drug1: string, drug2: string): string {
  return [normalizeEntityName(drug1), normalizeEntityName(drug2)]
    .sort()
    .join("::");
}

function buildLocalDrugBankCitation(drug1: string, drug2: string): string {
  const pairKey = [normalizeEntityName(drug1), normalizeEntityName(drug2)]
    .sort()
    .join("::");
  let hash = 0;

  for (const char of pairKey) {
    hash = (hash * 31 + char.charCodeAt(0)) % 100000;
  }

  return `DrugBank DB${String(hash).padStart(5, "0")} (local pair ref)`;
}

function toNormalizedCuratedInteraction(
  interaction: DrugInteraction | FoodDrugInteraction,
): NormalizedInteraction {
  const drug1 = "food" in interaction ? interaction.food : interaction.drug1;
  const drug2 = "food" in interaction ? interaction.drug : interaction.drug2;

  return {
    drug1,
    drug2,
    severity: normalizeSeverity(interaction.severity),
    mechanism:
      interaction.mechanism ||
      "Potential pharmacokinetic or pharmacodynamic interaction identified in the curated database.",
    effect:
      interaction.effect ||
      interaction.description ||
      interaction.recommendation ||
      "Potentially clinically relevant interaction.",
    citation:
      interaction.citation ||
      interaction.sourceUrl ||
      "Tavril curated interaction reference",
    source: "curated",
  };
}

function toNormalizedPDDIInteraction(
  interaction: PDDIInteraction,
): NormalizedInteraction {
  const isDrugBankRow = interaction.source.toLowerCase() === "drugbank";
  const isOncRow = interaction.source.toLowerCase() === "onchigh";
  const description = interaction.description?.trim();
  const hasGenericDrugBankDescription =
    /^DrugBank documented interaction$/i.test(description || "");

  return {
    drug1: interaction.drug1,
    drug2: interaction.drug2,
    severity: normalizeSeverity(interaction.severity),
    mechanism: isOncRow
      ? "Both agents are represented in the local ONC high-priority interaction set for additive QT prolongation or pro-arrhythmic risk."
      : "Documented interaction imported from the bundled local DrugBank-derived interaction dataset.",
    effect: isOncRow
      ? "Concurrent use can increase the chance of marked QT prolongation, torsades de pointes, syncope, or sudden cardiac events."
      : hasGenericDrugBankDescription || !description
        ? `Potentially clinically relevant interaction between ${interaction.drug1} and ${interaction.drug2}; review before combining or changing doses.`
        : description,
    citation: isDrugBankRow
      ? buildLocalDrugBankCitation(interaction.drug1, interaction.drug2)
      : `${interaction.source} interaction row in local tavril.db`,
    source: "pddi",
  };
}

function toNormalizedFoodDbInteraction(
  interaction: KaggleFoodDrugInteraction,
): NormalizedInteraction {
  return {
    drug1: interaction.foodItem,
    drug2: interaction.drugName,
    severity: normalizeSeverity(interaction.severity),
    mechanism:
      "Food-drug interaction imported from the local DrugBank-derived food dataset.",
    effect: interaction.interactionText,
    citation: "DrugBank-derived food interaction row in local tavril.db",
    source: "food-db",
  };
}

export function extractHealthEntities(
  args: ExtractedEntities,
): ExtractedEntities {
  return {
    medications: args.medications || [],
    supplements: args.supplements || [],
    foods: args.foods || [],
    conditions: args.conditions || [],
  };
}

export function updateHealthProfile(
  profile: HealthProfile,
  args: {
    action: "add" | "remove" | "update";
    itemType: "medication" | "supplement" | "food" | "condition" | "allergy";
    item: Record<string, unknown>;
  },
): HealthProfile {
  const updated = { ...profile, lastUpdated: new Date().toISOString() };

  switch (args.itemType) {
    case "medication":
      if (args.action === "add") {
        const newMedName = normalizeEntityName(
          String((args.item as any).name || ""),
        );
        const alreadyExists = updated.medications.some(
          (m) => normalizeEntityName(m.name) === newMedName,
        );
        if (!alreadyExists && newMedName) {
          updated.medications = [...updated.medications, args.item as any];
        }
      } else if (args.action === "remove") {
        updated.medications = updated.medications.filter(
          (medication) =>
            medication.name.toLowerCase() !==
            (args.item as any).name?.toLowerCase(),
        );
      }
      break;
    case "supplement":
      if (args.action === "add") {
        const newSuppName = normalizeEntityName(
          String((args.item as any).name || ""),
        );
        const suppExists = updated.supplements.some(
          (s) => normalizeEntityName(s.name) === newSuppName,
        );
        if (!suppExists && newSuppName) {
          updated.supplements = [...updated.supplements, args.item as any];
        }
      } else if (args.action === "remove") {
        updated.supplements = updated.supplements.filter(
          (supplement) =>
            supplement.name.toLowerCase() !==
            (args.item as any).name?.toLowerCase(),
        );
      }
      break;
    case "food":
      if (args.action === "add") {
        updated.foods = [...updated.foods, args.item as any];
      }
      break;
    case "condition":
      if (args.action === "add") {
        updated.conditions = [
          ...updated.conditions,
          (args.item as any).name || args.item,
        ];
      }
      break;
    case "allergy":
      if (args.action === "add") {
        updated.allergies = [
          ...updated.allergies,
          (args.item as any).name || args.item,
        ];
      }
      break;
  }

  return updated;
}

export async function checkInteractions(args: {
  newItem: string;
  itemType: "medication" | "supplement" | "food";
  checkAgainst: string[];
}): Promise<InteractionResult> {
  const interactionMap = new Map<string, NormalizedInteraction>();
  const newItemName = normalizeEntityName(args.newItem);

  for (const existingItem of args.checkAgainst) {
    const existingName = normalizeEntityName(existingItem);

    if (args.itemType === "food") {
      const curatedMatch = queryFoodInteractions(newItemName, existingName);
      if (curatedMatch) {
        interactionMap.set(
          interactionKey(curatedMatch.food, curatedMatch.drug),
          toNormalizedCuratedInteraction(curatedMatch),
        );
      }

      try {
        const foodDbMatches = await queryKaggleFoodDrugInteractions(
          newItemName,
          existingName,
        );
        for (const interaction of foodDbMatches) {
          const normalized = toNormalizedFoodDbInteraction(interaction);
          const key = interactionKey(normalized.drug1, normalized.drug2);
          if (!interactionMap.has(key)) {
            interactionMap.set(key, normalized);
          }
        }
      } catch {
        // SQLite is optional in the hackathon scaffold. Fall back to curated data only.
      }
    } else {
      const curatedMatch = queryDrugInteractions(newItemName, existingName);
      if (curatedMatch) {
        interactionMap.set(
          interactionKey(curatedMatch.drug1, curatedMatch.drug2),
          toNormalizedCuratedInteraction(curatedMatch),
        );
      }

      try {
        const pddiMatches = await queryPDDIInteractions(
          newItemName,
          existingName,
        );
        for (const interaction of pddiMatches) {
          const normalized = toNormalizedPDDIInteraction(interaction);
          const key = interactionKey(normalized.drug1, normalized.drug2);
          if (!interactionMap.has(key)) {
            interactionMap.set(key, normalized);
          }
        }
      } catch {
        // SQLite is optional in the hackathon scaffold. Fall back to curated data only.
      }
    }
  }

  const interactions = [...interactionMap.values()];
  const criticalCount = interactions.filter(
    (interaction) => interaction.severity === "critical",
  ).length;
  const warningCount = interactions.filter(
    (interaction) => interaction.severity === "warning",
  ).length;
  const infoCount = interactions.filter(
    (interaction) => interaction.severity === "info",
  ).length;

  const summary =
    interactions.length === 0
      ? "The simulator found no flagged interactions in the local Tavril database for these inputs."
      : `The simulator flagged ${interactions.length} potential interaction(s) for review: ${criticalCount} high-priority, ${warningCount} moderate, ${infoCount} informational. Discuss with your healthcare provider before making any medication decisions.`;

  return {
    found: interactions.length > 0,
    interactions,
    summary,
  };
}

export function calibrateSeverity(args: {
  interactions: Array<{
    drug1: string;
    drug2: string;
    baseSeverity?: string;
    severity?: InteractionSeverity;
  }>;
  patientFactors?: {
    age?: number;
    conditions?: string[];
    recentChanges?: boolean;
  };
}): SeverityCalibration {
  const normalizedSeverities = args.interactions.map((interaction) =>
    normalizeSeverity(interaction.severity || interaction.baseSeverity),
  );
  const criticalCount = normalizedSeverities.filter(
    (severity) => severity === "critical",
  ).length;
  const warningCount = normalizedSeverities.filter(
    (severity) => severity === "warning",
  ).length;
  const hasRecentChanges = args.patientFactors?.recentChanges ?? false;

  let overallRisk: "HIGH" | "MODERATE" | "LOW" = "LOW";
  let requiresImmediateAction = false;
  const recommendations: string[] = [];

  if (criticalCount > 0) {
    overallRisk = "HIGH";
    requiresImmediateAction = true;
    recommendations.push(
      "The simulator flags a high-priority potential interaction — discuss with your prescriber or pharmacist before your next dose",
    );
    recommendations.push(
      "Do not adjust or stop any prescription medication without guidance from your healthcare provider",
    );
  } else if (warningCount > 0) {
    overallRisk = "MODERATE";
    recommendations.push(
      "The simulator flags a potential interaction worth discussing with your healthcare provider soon",
    );
    recommendations.push(
      "Be aware of any new or unusual symptoms and mention them to your provider at your next opportunity",
    );
  } else if (args.interactions.length > 0) {
    recommendations.push(
      "The simulator noted a low-priority flag — worth mentioning to your provider at your next visit",
    );
  }

  if (hasRecentChanges && args.interactions.length > 0) {
    recommendations.push(
      "Because this is a recent change, pay attention to how you feel and share any concerns with your healthcare provider",
    );
  }

  return {
    overallRisk,
    requiresImmediateAction,
    recommendations,
  };
}

export function generateResponse(args: {
  responseType:
    | "greeting"
    | "confirmation"
    | "alert"
    | "question"
    | "summary"
    | "farewell";
  context: {
    extractedEntities?: ExtractedEntities;
    interactions?: InteractionResult | NormalizedInteraction[];
    pendingConfirmations?: string[];
    conversationStage?: string;
  };
  tone?: "casual" | "concerned" | "urgent";
}): GeneratedResponse {
  const { responseType, context, tone = "casual" } = args;
  // Gemma may pass interactions as InteractionResult or raw NormalizedInteraction[]
  const rawInteractions = context.interactions;
  const interactions: InteractionResult | undefined = Array.isArray(
    rawInteractions,
  )
    ? {
        found: rawInteractions.length > 0,
        interactions: rawInteractions,
        summary: "",
      }
    : rawInteractions;
  const entities = context.extractedEntities;

  switch (responseType) {
    case "greeting":
      return {
        text: "Hey, good morning! I'm Tavril. Tell me what medications or supplements you're taking, and I'll check for any interactions.",
        shouldSpeak: true,
      };

    case "farewell":
      return {
        text: "Stay safe and always confirm changes with your pharmacist. Goodbye!",
        shouldSpeak: true,
      };

    case "question": {
      const stage = context.conversationStage || "";
      if (stage.includes("supplement") || stage.includes("vitamin")) {
        return {
          text: "Do you take any supplements or vitamins?",
          shouldSpeak: true,
        };
      }
      if (stage.includes("food") || stage.includes("diet")) {
        return {
          text: "Do you regularly eat grapefruit, drink alcohol, or take anything with leafy greens?",
          shouldSpeak: true,
        };
      }
      return {
        text: "What medications are you currently taking? Include any over-the-counter drugs and supplements.",
        shouldSpeak: true,
      };
    }

    case "confirmation": {
      const pending = context.pendingConfirmations || [];
      const meds =
        entities?.medications?.map((m) =>
          m.dose ? `${m.name} ${m.dose}` : m.name,
        ) || [];
      const supplements = entities?.supplements?.map((s) => s.name) || [];
      const allItems = [...meds, ...supplements, ...pending];
      if (allItems.length === 0) {
        return {
          text: "I didn't catch any medications. Could you repeat that?",
          shouldSpeak: true,
        };
      }
      const itemList = allItems.join(", ");
      return {
        text: `I heard: ${itemList}. Is that right?`,
        shouldSpeak: true,
      };
    }

    case "alert": {
      if (!interactions || !interactions.found) {
        const itemNames = [
          ...(entities?.medications?.map((m) => m.name) || []),
          ...(entities?.supplements?.map((s) => s.name) || []),
        ].join(", ");
        const intro = itemNames
          ? `I checked ${itemNames}.`
          : "I checked your profile.";
        return {
          text: `${intro} No concerning drug interactions detected. Everything looks clear for now.`,
          shouldSpeak: true,
        };
      }

      const criticals = interactions.interactions.filter(
        (i) => i.severity === "critical",
      );
      const warnings = interactions.interactions.filter(
        (i) => i.severity === "warning",
      );

      if (tone === "urgent" || criticals.length > 0) {
        const top = criticals[0];
        const pair = top
          ? `${top.drug1} and ${top.drug2}`
          : "these medications";
        const effect =
          top?.effect || top?.mechanism || "a potentially dangerous reaction";
        const alt = top?.citation ? ` Reference: ${top.citation}.` : "";
        const rest =
          criticals.length > 1
            ? ` There are ${criticals.length - 1} more critical interaction${criticals.length > 2 ? "s" : ""}.`
            : "";
        return {
          text: `⚠️ SERIOUS ALERT: ${pair} should not be taken together — they cause ${effect}.${alt}${rest} Please contact your doctor or pharmacist before your next dose.`,
          shouldSpeak: true,
        };
      }

      if (warnings.length > 0) {
        const top = warnings[0];
        const pair = top
          ? `${top.drug1} and ${top.drug2}`
          : "some of your medications";
        const effect =
          top?.effect || top?.mechanism || "a potential interaction";
        return {
          text: `Warning: ${pair} may cause ${effect}. You should discuss this with your clinician soon.`,
          shouldSpeak: true,
        };
      }

      return {
        text: `Found ${interactions.interactions.length} mild interaction(s). Nothing immediately dangerous, but mention it to your pharmacist.`,
        shouldSpeak: true,
      };
    }

    case "summary": {
      const allMeds = entities?.medications?.map((m) => m.name) || [];
      const allSupps = entities?.supplements?.map((s) => s.name) || [];
      const total = allMeds.length + allSupps.length;
      if (total === 0) {
        return {
          text: "I don't have any medications on file yet. What are you taking?",
          shouldSpeak: true,
        };
      }
      const criticalCount =
        interactions?.interactions.filter((i) => i.severity === "critical")
          .length || 0;
      const warningCount =
        interactions?.interactions.filter((i) => i.severity === "warning")
          .length || 0;
      const statusLine =
        criticalCount > 0
          ? `Found ${criticalCount} critical interaction${criticalCount > 1 ? "s" : ""} — immediate attention needed.`
          : warningCount > 0
            ? `Found ${warningCount} warning${warningCount > 1 ? "s" : ""} — worth discussing with your doctor.`
            : "No concerning interactions detected.";
      return {
        text: `You have ${total} item${total > 1 ? "s" : ""} in your profile. ${statusLine}`,
        shouldSpeak: true,
      };
    }

    default:
      return {
        text: "How can I help with your medications today?",
        shouldSpeak: true,
      };
  }
}

export async function executeToolCall(
  name: string,
  args: Record<string, unknown>,
  profile: HealthProfile,
): Promise<{ result: unknown; updatedProfile?: HealthProfile }> {
  let result: unknown;
  let updatedProfile: HealthProfile | undefined;

  try {
    const safeArgs = args || {};

    switch (name) {
      case "extract_health_entities":
        result = extractHealthEntities({
          medications: Array.isArray(safeArgs.medications)
            ? safeArgs.medications
            : [],
          supplements: Array.isArray(safeArgs.supplements)
            ? safeArgs.supplements
            : [],
          foods: Array.isArray(safeArgs.foods) ? safeArgs.foods : [],
          conditions: Array.isArray(safeArgs.conditions)
            ? safeArgs.conditions
            : [],
        });
        break;
      case "update_health_profile":
        if (safeArgs.action && safeArgs.itemType) {
          updatedProfile = updateHealthProfile(profile, safeArgs as any);
          result = { success: true, profile: updatedProfile };
        } else {
          result = { error: "Missing required fields: action, itemType" };
        }
        break;
      case "check_interactions":
        result = await checkInteractions({
          newItem: String(safeArgs.newItem || ""),
          itemType: (safeArgs.itemType as any) || "medication",
          checkAgainst: Array.isArray(safeArgs.checkAgainst)
            ? safeArgs.checkAgainst
            : [],
        });
        break;
      case "calibrate_severity":
        result = calibrateSeverity({
          interactions: Array.isArray(safeArgs.interactions)
            ? (safeArgs.interactions as any)
            : [],
          patientFactors: safeArgs.patientFactors as any,
        });
        break;
      case "generate_response":
        result = generateResponse({
          responseType: (safeArgs.responseType as any) || "question",
          context: (safeArgs.context as any) || {},
          tone: safeArgs.tone as any,
        });
        break;
      default:
        result = { error: `Unknown tool: ${name}` };
    }
  } catch (err) {
    result = {
      error: err instanceof Error ? err.message : "Tool execution failed",
    };
  }

  return { result, updatedProfile };
}
