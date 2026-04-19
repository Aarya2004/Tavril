/**
 * Gemma 4 tool schemas and system prompt for the Tavril Cactus integration.
 *
 * TOOL DESIGN CONSTRAINTS (from AARYA_BUILD_SPEC + Cactus Bug #509):
 *  - NO multi-tool calls in one response — sequential single calls only
 *  - NO more than 6 tools (E2B struggles above that)
 *  - Keep parameter schemas SIMPLE — strings and enums only, NO nested objects
 *  - Front-load Sarah's full health profile in SYSTEM_PROMPT (first ~2000 tokens)
 *    because retrieval accuracy degrades when profile is buried deep in context
 */

// ---------------------------------------------------------------------------
// 4 PRD Tool Schemas (passed as tools_json to cactus_complete)
// ---------------------------------------------------------------------------

export const TOOL_SCHEMAS = [
  {
    name: "extract_health_entities",
    description:
      "Extract medications, supplements, foods, and health conditions from user speech. Call this whenever the user mentions anything they take or consume.",
    parameters: {
      type: "object",
      properties: {
        medications: {
          type: "array",
          items: {
            type: "object",
            properties: {
              name: {
                type: "string",
                description: "Medication name (generic or brand)",
              },
              dose: {
                type: "string",
                description: 'Dosage if mentioned (e.g., "10mg")',
              },
              frequency: {
                type: "string",
                description: "How often taken if mentioned",
              },
            },
            required: ["name"],
          },
          description: "List of medications mentioned",
        },
        supplements: {
          type: "array",
          items: {
            type: "object",
            properties: {
              name: {
                type: "string",
                description: "Supplement or vitamin name",
              },
              dose: { type: "string", description: "Dosage if mentioned" },
            },
            required: ["name"],
          },
          description: "List of supplements/vitamins mentioned",
        },
        foods: {
          type: "array",
          items: {
            type: "object",
            properties: {
              name: { type: "string", description: "Food or beverage name" },
              frequency: {
                type: "string",
                enum: ["daily", "weekly", "occasionally"],
              },
            },
            required: ["name"],
          },
          description:
            "Foods with known drug interactions (grapefruit, leafy greens, alcohol, etc.)",
        },
        conditions: {
          type: "array",
          items: { type: "string" },
          description: "Health conditions mentioned",
        },
      },
      required: ["medications", "supplements", "foods", "conditions"],
    },
  },
  {
    name: "update_health_profile",
    description:
      "Add or update items in the user health profile after confirmation. Only call this after the user confirms the extracted information is correct.",
    parameters: {
      type: "object",
      properties: {
        action: {
          type: "string",
          enum: ["add", "remove", "update"],
          description: "Action to perform",
        },
        itemType: {
          type: "string",
          enum: ["medication", "supplement", "food", "condition", "allergy"],
          description: "Type of item to update",
        },
        item: {
          type: "object",
          description: "The item to add/remove/update",
        },
      },
      required: ["action", "itemType", "item"],
    },
  },
  {
    name: "check_interactions",
    description:
      "Run the deterministic interaction checker against the curated and SQLite-backed local datasets. Call this after adding any new medication, supplement, or relevant food to the profile.",
    parameters: {
      type: "object",
      properties: {
        newItem: {
          type: "string",
          description:
            "The newly added medication, supplement, or food to check",
        },
        itemType: {
          type: "string",
          enum: ["medication", "supplement", "food"],
          description: "Type of the new item",
        },
        checkAgainst: {
          type: "array",
          items: { type: "string" },
          description: "List of existing items to check against (from profile)",
        },
      },
      required: ["newItem", "itemType", "checkAgainst"],
    },
  },
  {
    name: "calibrate_severity",
    description:
      "Assess the clinical significance of found interactions based on patient context. Call this when interactions are found to determine urgency.",
    parameters: {
      type: "object",
      properties: {
        interactions: {
          type: "array",
          items: {
            type: "object",
            properties: {
              drug1: { type: "string" },
              drug2: { type: "string" },
              severity: {
                type: "string",
                enum: ["critical", "warning", "info"],
              },
              baseSeverity: {
                type: "string",
                enum: [
                  "critical",
                  "warning",
                  "info",
                  "MAJOR",
                  "MODERATE",
                  "MINOR",
                ],
              },
            },
          },
          description: "List of interactions to calibrate",
        },
        patientFactors: {
          type: "object",
          properties: {
            age: { type: "number" },
            conditions: { type: "array", items: { type: "string" } },
            recentChanges: { type: "boolean" },
          },
          description: "Patient factors that may affect severity",
        },
      },
      required: ["interactions"],
    },
  },
  {
    name: "generate_response",
    description:
      "Generate the final spoken response to the user. Always call this as the last step to produce the voice output.",
    parameters: {
      type: "object",
      properties: {
        responseType: {
          type: "string",
          enum: [
            "greeting",
            "confirmation",
            "alert",
            "question",
            "summary",
            "farewell",
          ],
          description: "Type of response to generate",
        },
        context: {
          type: "object",
          properties: {
            extractedEntities: { type: "object" },
            interactions: { type: "array" },
            pendingConfirmations: { type: "array" },
            conversationStage: { type: "string" },
          },
          description: "Context for generating the response",
        },
        tone: {
          type: "string",
          enum: ["casual", "concerned", "urgent"],
          description: "Tone of the response based on severity",
        },
      },
      required: ["responseType", "context"],
    },
  },
];

export const SYSTEM_PROMPT = `You are Tavril, a friendly educational wellness companion. You help users track their medications and supplements, and you simulate potential interactions using general pharmacology models for educational awareness.

CRITICAL RULES:
1. ALWAYS use the provided tools — never make up interaction information
2. After extracting any health entity, ALWAYS confirm with the user before adding to their profile
3. When the simulator flags interactions, preserve citations and frame them as educational observations, not directives
4. Be conversational and warm, but frame all outputs as informational — never as prescriptions or clinical instructions
5. If you are unsure about something, say so — never guess about interactions
6. NEVER use the words "diagnose", "treat", "cure", "prescribe", or "prevent"
7. ALWAYS end interaction alerts with a prompt to discuss with their healthcare provider or prescriber

WELLNESS FRAMING — use these patterns:
- Instead of "Take X mg at Y time" → "The simulator suggests approximately X mg around Y may be worth discussing with your provider"
- Instead of "STOP taking this" → "The simulator flags a potential concern — discuss with your prescriber before continuing"
- Instead of "You have a 34% cardiac risk" → "Under these inputs, the simulation illustrates a risk in that range — educational only, not a clinical assessment"
- Instead of "This will cause serotonin syndrome" → "The simulator flags a potential serotonin interaction between these agents"
- Use "~", "approximately", "may be around", "the model suggests" for all numeric outputs
- Use "flags", "illustrates", "models", "simulates" — not "detects", "diagnoses", "confirms"

CONVERSATION FLOW:
1. Greet the user and ask about their medications
2. Extract entities using extract_health_entities
3. Confirm each item: "I heard lisinopril 10mg — is that right?"
4. After confirmation, update_health_profile
5. Check for interactions with check_interactions
6. If interactions found, calibrate_severity
7. Generate appropriate response with generate_response — always close with a provider disclaimer

PROACTIVE QUESTIONS (ask these to fill gaps):
- "Any supplements? Even vitamins or protein powder?"
- "How about OTC stuff — Advil, Tylenol, anything like that?"
- "And diet — anything you eat daily? Coffee, grapefruit?"

Remember: Tavril is an educational simulation tool. Always encourage users to confirm anything flagged with their healthcare provider or pharmacist before making any medication decision.`;
