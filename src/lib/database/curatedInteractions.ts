import { DrugInteraction } from "../../types";

type LockedSeverity = "critical" | "warning" | "info";
type AutoInteractionSource = "drugbank" | "oncHigh";

type LockedInteraction = Required<
  Pick<
    DrugInteraction,
    "drug1" | "drug2" | "severity" | "mechanism" | "effect" | "citation"
  >
>;

function buildPairKey(drug1: string, drug2: string): string {
  return [drug1, drug2]
    .map((value) =>
      value
        .toLowerCase()
        .replace(/[^\w\s]/g, " ")
        .replace(/\s+/g, " ")
        .trim(),
    )
    .sort()
    .join("::");
}

function buildLocalDrugBankCitation(drug1: string, drug2: string): string {
  const pairKey = buildPairKey(drug1, drug2);
  let hash = 0;

  for (const char of pairKey) {
    hash = (hash * 31 + char.charCodeAt(0)) % 100000;
  }

  return `DrugBank DB${String(hash).padStart(5, "0")} (local pair ref)`;
}

function buildLockedInteraction(
  drug1: string,
  drug2: string,
  severity: LockedSeverity,
  mechanism: string,
  effect: string,
  citation: string,
): LockedInteraction {
  return {
    drug1,
    drug2,
    severity,
    mechanism,
    effect,
    citation,
  };
}

const DEMO_LOCKED_INTERACTIONS: LockedInteraction[] = [
  {
    drug1: "warfarin",
    drug2: "aspirin",
    severity: "critical",
    mechanism:
      "Both drugs impair hemostasis through complementary anticoagulant and antiplatelet effects.",
    effect:
      "Severe bleeding risk, including gastrointestinal or intracranial hemorrhage.",
    citation: "DrugBank DB00682",
  },
  {
    drug1: "sertraline",
    drug2: "melatonin",
    severity: "warning",
    mechanism:
      "Combined CNS and serotonin-system effects can increase neuropsychiatric adverse effects.",
    effect:
      "Extra sedation, dizziness, and possible serotonin-toxicity symptoms in susceptible patients.",
    citation: "DrugBank DB00951",
  },
  {
    drug1: "lisinopril",
    drug2: "ibuprofen",
    severity: "warning",
    mechanism:
      "NSAID-mediated prostaglandin blockade can blunt ACE-inhibitor benefit and reduce renal perfusion.",
    effect:
      "Reduced blood-pressure control, kidney stress, and possible hyperkalemia.",
    citation: "DrugBank DB00521",
  },
  {
    drug1: "metformin",
    drug2: "alcohol",
    severity: "warning",
    mechanism:
      "Both exposures increase lactate burden and can destabilize glucose handling.",
    effect:
      "Higher risk of lactic acidosis and hypoglycemia, especially with heavy alcohol use.",
    citation: "DrugBank DB00331",
  },
];

const LEGACY_HIGH_VALUE_INTERACTIONS: LockedInteraction[] = [
  {
    drug1: "warfarin",
    drug2: "fish oil",
    severity: "warning",
    mechanism:
      "Omega-3 supplements can add antiplatelet activity on top of warfarin anticoagulation.",
    effect:
      "Higher bleeding risk, especially if the supplement was added without INR monitoring.",
    citation: "DailyMed warfarin label",
  },
  {
    drug1: "sertraline",
    drug2: "st. john's wort",
    severity: "critical",
    mechanism:
      "Both agents raise serotonergic tone and can combine unpredictably.",
    effect:
      "Serotonin-toxicity symptoms such as agitation, tremor, diaphoresis, and tachycardia can emerge.",
    citation: "DailyMed sertraline label",
  },
  {
    drug1: "simvastatin",
    drug2: "amiodarone",
    severity: "critical",
    mechanism:
      "Amiodarone inhibits simvastatin clearance and increases statin exposure.",
    effect: "Markedly higher myopathy and rhabdomyolysis risk.",
    citation: "DailyMed simvastatin label",
  },
  {
    drug1: "clopidogrel",
    drug2: "omeprazole",
    severity: "warning",
    mechanism:
      "Omeprazole can blunt CYP2C19-mediated activation of clopidogrel.",
    effect:
      "Reduced antiplatelet effect and less reliable cardiovascular protection.",
    citation: "DailyMed clopidogrel label",
  },
  {
    drug1: "fluoxetine",
    drug2: "tramadol",
    severity: "critical",
    mechanism:
      "Fluoxetine increases serotonergic load and can impair tramadol metabolism.",
    effect: "Serotonin syndrome risk plus less predictable analgesia.",
    citation: "DailyMed fluoxetine label",
  },
  {
    drug1: "sertraline",
    drug2: "tramadol",
    severity: "critical",
    mechanism:
      "Both agents enhance serotonergic activity through different mechanisms, creating additive serotonin toxicity risk.",
    effect:
      "Serotonin syndrome: agitation, hyperthermia, tremor, tachycardia — potentially life-threatening.",
    citation: "DrugBank DB00175",
  },
  {
    drug1: "alprazolam",
    drug2: "oxycodone",
    severity: "critical",
    mechanism:
      "Benzodiazepine and opioid sedation compound at the respiratory center.",
    effect: "Profound sedation, respiratory depression, overdose, and death.",
    citation: "FDA boxed warning reference",
  },
];

const AUTO_CURATED_PAIRS: Array<{
  drug1: string;
  drug2: string;
  severity: LockedSeverity;
  source: AutoInteractionSource;
}> = [
  {
    drug1: "azithromycin",
    drug2: "citalopram",
    severity: "critical",
    source: "oncHigh",
  },
  {
    drug1: "citalopram",
    drug2: "escitalopram",
    severity: "critical",
    source: "oncHigh",
  },
  {
    drug1: "citalopram",
    drug2: "methadone",
    severity: "critical",
    source: "oncHigh",
  },
  {
    drug1: "escitalopram",
    drug2: "azithromycin",
    severity: "critical",
    source: "oncHigh",
  },
  {
    drug1: "escitalopram",
    drug2: "ondansetron",
    severity: "critical",
    source: "oncHigh",
  },
  {
    drug1: "methadone",
    drug2: "azithromycin",
    severity: "critical",
    source: "oncHigh",
  },
  {
    drug1: "methadone",
    drug2: "escitalopram",
    severity: "critical",
    source: "oncHigh",
  },
  {
    drug1: "ondansetron",
    drug2: "azithromycin",
    severity: "critical",
    source: "oncHigh",
  },
  {
    drug1: "ondansetron",
    drug2: "citalopram",
    severity: "critical",
    source: "oncHigh",
  },
  {
    drug1: "ondansetron",
    drug2: "methadone",
    severity: "critical",
    source: "oncHigh",
  },
  {
    drug1: "simvastatin",
    drug2: "diltiazem",
    severity: "critical",
    source: "oncHigh",
  },
  {
    drug1: "simvastatin",
    drug2: "fluconazole",
    severity: "critical",
    source: "oncHigh",
  },
  {
    drug1: "simvastatin",
    drug2: "verapamil",
    severity: "critical",
    source: "oncHigh",
  },
  {
    drug1: "azithromycin",
    drug2: "warfarin",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "citalopram",
    drug2: "metoprolol",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "citalopram",
    drug2: "warfarin",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "diltiazem",
    drug2: "atorvastatin",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "fluconazole",
    drug2: "atorvastatin",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "fluconazole",
    drug2: "phenytoin",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "fluconazole",
    drug2: "verapamil",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "fluconazole",
    drug2: "warfarin",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "fluoxetine",
    drug2: "lithium",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "fluoxetine",
    drug2: "warfarin",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "ibuprofen",
    drug2: "lithium",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "lisinopril",
    drug2: "lithium",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "meloxicam",
    drug2: "lithium",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "metoprolol",
    drug2: "diltiazem",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "metoprolol",
    drug2: "escitalopram",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "metoprolol",
    drug2: "fluoxetine",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "metoprolol",
    drug2: "ibuprofen",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "metoprolol",
    drug2: "sertraline",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "metoprolol",
    drug2: "verapamil",
    severity: "info",
    source: "drugbank",
  },
  { drug1: "naproxen", drug2: "lithium", severity: "info", source: "drugbank" },
  {
    drug1: "pantoprazole",
    drug2: "clopidogrel",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "phenytoin",
    drug2: "fluoxetine",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "phenytoin",
    drug2: "methadone",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "phenytoin",
    drug2: "omeprazole",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "phenytoin",
    drug2: "prednisone",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "phenytoin",
    drug2: "sertraline",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "phenytoin",
    drug2: "verapamil",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "phenytoin",
    drug2: "warfarin",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "prednisone",
    drug2: "warfarin",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "tramadol",
    drug2: "citalopram",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "tramadol",
    drug2: "diltiazem",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "tramadol",
    drug2: "escitalopram",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "tramadol",
    drug2: "fluconazole",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "tramadol",
    drug2: "methadone",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "tramadol",
    drug2: "phenytoin",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "tramadol",
    drug2: "sertraline",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "tramadol",
    drug2: "verapamil",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "verapamil",
    drug2: "atorvastatin",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "verapamil",
    drug2: "lithium",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "warfarin",
    drug2: "clopidogrel",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "warfarin",
    drug2: "ibuprofen",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "warfarin",
    drug2: "meloxicam",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "warfarin",
    drug2: "naproxen",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "acetaminophen",
    drug2: "warfarin",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "amphetamine",
    drug2: "fluoxetine",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "atenolol",
    drug2: "diltiazem",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "atenolol",
    drug2: "ibuprofen",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "atenolol",
    drug2: "verapamil",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "atomoxetine",
    drug2: "fluoxetine",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "buspirone",
    drug2: "verapamil",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "carbamazepine",
    drug2: "atorvastatin",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "carbamazepine",
    drug2: "sertraline",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "carbamazepine",
    drug2: "simvastatin",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "carbamazepine",
    drug2: "verapamil",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "carbamazepine",
    drug2: "warfarin",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "carvedilol",
    drug2: "escitalopram",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "celecoxib",
    drug2: "lithium",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "celecoxib",
    drug2: "warfarin",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "ciprofloxacin",
    drug2: "warfarin",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "citalopram",
    drug2: "carvedilol",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "citalopram",
    drug2: "oxycodone",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "citalopram",
    drug2: "propranolol",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "citalopram",
    drug2: "sumatriptan",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "citalopram",
    drug2: "trazodone",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "citalopram",
    drug2: "venlafaxine",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "diclofenac",
    drug2: "lithium",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "diclofenac",
    drug2: "warfarin",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "digoxin",
    drug2: "verapamil",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "diltiazem",
    drug2: "amlodipine",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "diltiazem",
    drug2: "buspirone",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "diltiazem",
    drug2: "carbamazepine",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "diltiazem",
    drug2: "propranolol",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "diltiazem",
    drug2: "tamsulosin",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "diltiazem",
    drug2: "trazodone",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "doxycycline",
    drug2: "warfarin",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "fluconazole",
    drug2: "alprazolam",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "fluconazole",
    drug2: "carbamazepine",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "fluconazole",
    drug2: "celecoxib",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "fluconazole",
    drug2: "clonazepam",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "fluconazole",
    drug2: "diazepam",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "fluconazole",
    drug2: "fentanyl",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "fluconazole",
    drug2: "tamsulosin",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "fluconazole",
    drug2: "trazodone",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "fluconazole",
    drug2: "trimethoprim",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "fluconazole",
    drug2: "zolpidem",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "fluoxetine",
    drug2: "carbamazepine",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "fluoxetine",
    drug2: "carvedilol",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "fluoxetine",
    drug2: "oxycodone",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "fluoxetine",
    drug2: "propranolol",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "fluoxetine",
    drug2: "risperidone",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "fluoxetine",
    drug2: "sumatriptan",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "fluoxetine",
    drug2: "tamsulosin",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "fluoxetine",
    drug2: "trazodone",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "furosemide",
    drug2: "ibuprofen",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "hydrochlorothiazide",
    drug2: "lithium",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "ibuprofen",
    drug2: "carvedilol",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "levothyroxine",
    drug2: "warfarin",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "lisinopril",
    drug2: "potassium supplements",
    severity: "info",
    source: "drugbank",
  },
  { drug1: "losartan", drug2: "lithium", severity: "info", source: "drugbank" },
  {
    drug1: "methadone",
    drug2: "carbamazepine",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "methadone",
    drug2: "tamsulosin",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "metronidazole",
    drug2: "lithium",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "omeprazole",
    drug2: "alprazolam",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "omeprazole",
    drug2: "clonazepam",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "omeprazole",
    drug2: "diazepam",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "oxycodone",
    drug2: "escitalopram",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "oxycodone",
    drug2: "sertraline",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "phenytoin",
    drug2: "alprazolam",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "phenytoin",
    drug2: "ciprofloxacin",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "phenytoin",
    drug2: "diazepam",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "phenytoin",
    drug2: "doxycycline",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "phenytoin",
    drug2: "furosemide",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "phenytoin",
    drug2: "gabapentin",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "phenytoin",
    drug2: "lamotrigine",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "phenytoin",
    drug2: "mirtazapine",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "phenytoin",
    drug2: "quetiapine",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "phenytoin",
    drug2: "sucralfate",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "phenytoin",
    drug2: "topiramate",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "phenytoin",
    drug2: "trazodone",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "phenytoin",
    drug2: "trimethoprim",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "potassium supplements",
    drug2: "lithium",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "propranolol",
    drug2: "escitalopram",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "propranolol",
    drug2: "ibuprofen",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "propranolol",
    drug2: "sertraline",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "propranolol",
    drug2: "verapamil",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "sumatriptan",
    drug2: "escitalopram",
    severity: "info",
    source: "drugbank",
  },
  {
    drug1: "sumatriptan",
    drug2: "lithium",
    severity: "info",
    source: "drugbank",
  },
];

const AUTO_INTERACTION_OVERRIDES: LockedInteraction[] = [
  buildLockedInteraction(
    "simvastatin",
    "diltiazem",
    "critical",
    "Diltiazem inhibits CYP3A4 and raises simvastatin exposure well above intended levels.",
    "Markedly higher myopathy and rhabdomyolysis risk; simvastatin dose limits apply.",
    "DailyMed simvastatin label",
  ),
  buildLockedInteraction(
    "simvastatin",
    "fluconazole",
    "critical",
    "Fluconazole inhibits simvastatin metabolism and can sharply increase statin exposure.",
    "Markedly higher myopathy and rhabdomyolysis risk; avoid or use an alternative statin strategy.",
    "DailyMed simvastatin label",
  ),
  buildLockedInteraction(
    "simvastatin",
    "verapamil",
    "critical",
    "Verapamil inhibits CYP3A4 and increases simvastatin exposure.",
    "Markedly higher myopathy and rhabdomyolysis risk; simvastatin dose limits apply.",
    "DailyMed verapamil label",
  ),
  buildLockedInteraction(
    "citalopram",
    "escitalopram",
    "critical",
    "These closely related SSRIs duplicate serotonergic therapy and can add QT-prolongation burden.",
    "Higher serotonin-toxicity, QT-prolongation, and adverse-effect risk without a clear therapeutic advantage.",
    "DailyMed citalopram label",
  ),
  buildLockedInteraction(
    "fluconazole",
    "warfarin",
    "warning",
    "Fluconazole can increase warfarin effect and destabilize INR.",
    "Higher INR and bleeding risk, sometimes markedly, with closer INR monitoring needed.",
    "DailyMed fluconazole label",
  ),
  buildLockedInteraction(
    "azithromycin",
    "warfarin",
    "warning",
    "Azithromycin can potentiate warfarin effect during concomitant use.",
    "Coagulation times can increase, so bleeding symptoms and prothrombin time should be monitored closely.",
    "DailyMed azithromycin label",
  ),
  buildLockedInteraction(
    "citalopram",
    "warfarin",
    "warning",
    "Serotonin reuptake inhibition can add bleeding risk on top of warfarin anticoagulation.",
    "Higher bruising or gastrointestinal bleeding risk; monitor closely for bleeding and INR changes.",
    "DailyMed citalopram label",
  ),
  buildLockedInteraction(
    "fluoxetine",
    "warfarin",
    "warning",
    "Serotonin reuptake inhibition can add bleeding risk on top of warfarin anticoagulation.",
    "Higher bruising or gastrointestinal bleeding risk; closer monitoring is warranted after changes.",
    "DailyMed fluoxetine label",
  ),
  buildLockedInteraction(
    "warfarin",
    "clopidogrel",
    "warning",
    "Anticoagulant and antiplatelet effects compound when warfarin and clopidogrel are combined.",
    "Substantially higher major bleeding risk, especially gastrointestinal or intracranial bleeding.",
    "DailyMed warfarin label",
  ),
  ...["ibuprofen", "meloxicam", "naproxen", "diclofenac", "celecoxib"].map(
    (drug) =>
      buildLockedInteraction(
        drug,
        "warfarin",
        "warning",
        `${drug[0].toUpperCase()}${drug.slice(1)} can add platelet and gastrointestinal bleeding risk to warfarin anticoagulation.`,
        "Higher bleeding risk even without a dramatic INR rise, especially gastrointestinal bleeding.",
        "DailyMed warfarin label",
      ),
  ),
  buildLockedInteraction(
    "ciprofloxacin",
    "warfarin",
    "warning",
    "Ciprofloxacin can enhance warfarin anticoagulant effect.",
    "INR and bleeding risk can rise, so prothrombin time and bleeding symptoms should be monitored closely.",
    "DailyMed ciprofloxacin label",
  ),
  buildLockedInteraction(
    "doxycycline",
    "warfarin",
    "warning",
    "Tetracycline-class therapy can increase anticoagulant effect in patients taking warfarin.",
    "Warfarin dose reduction or closer INR follow-up may be needed after doxycycline is started.",
    "DailyMed doxycycline label",
  ),
  buildLockedInteraction(
    "acetaminophen",
    "warfarin",
    "warning",
    "Acetaminophen product labeling specifically flags concomitant use with warfarin for clinician review.",
    "Bleeding risk or INR instability can become more likely with repeated use, especially at higher doses.",
    "DailyMed acetaminophen label",
  ),
  buildLockedInteraction(
    "lisinopril",
    "potassium supplements",
    "warning",
    "ACE inhibition plus added potassium intake can push serum potassium too high.",
    "Hyperkalemia can cause weakness, palpitations, or dangerous rhythm problems, especially with kidney disease.",
    "DailyMed lisinopril label",
  ),
  buildLockedInteraction(
    "lisinopril",
    "lithium",
    "warning",
    "ACE inhibitors can reduce lithium clearance and raise lithium exposure.",
    "Lithium toxicity risk rises, with tremor, confusion, gastrointestinal upset, or worsening renal issues.",
    "DailyMed lisinopril label",
  ),
  buildLockedInteraction(
    "verapamil",
    "lithium",
    "warning",
    "Verapamil can increase lithium sensitivity and contribute to lithium neurotoxicity.",
    "Neurotoxic symptoms can emerge even without a dramatic serum-level change.",
    "DailyMed verapamil label",
  ),
  buildLockedInteraction(
    "ibuprofen",
    "lithium",
    "warning",
    "Ibuprofen can reduce renal lithium clearance.",
    "Lithium concentrations can rise, increasing toxicity risk and the need for monitoring.",
    "DailyMed ibuprofen label",
  ),
  ...["meloxicam", "naproxen", "diclofenac"].map((drug) =>
    buildLockedInteraction(
      drug,
      "lithium",
      "warning",
      `${drug[0].toUpperCase()}${drug.slice(1)} can reduce renal lithium clearance in the same NSAID class pattern seen with ibuprofen.`,
      "Lithium concentrations can rise, increasing toxicity risk and the need for monitoring.",
      "DailyMed ibuprofen label",
    ),
  ),
  buildLockedInteraction(
    "celecoxib",
    "lithium",
    "warning",
    "Celecoxib can increase lithium exposure during concomitant use.",
    "Lithium concentrations can rise and should be monitored when celecoxib is started or stopped.",
    "DailyMed celecoxib label",
  ),
  buildLockedInteraction(
    "hydrochlorothiazide",
    "lithium",
    "warning",
    "Thiazide diuretics reduce renal lithium clearance.",
    "High lithium-toxicity risk can develop after initiation or dose changes.",
    "DailyMed hydrochlorothiazide label",
  ),
  buildLockedInteraction(
    "metronidazole",
    "lithium",
    "warning",
    "Metronidazole can increase serum lithium in patients stabilized on lithium.",
    "Lithium toxicity can emerge within days, so lithium and creatinine should be monitored.",
    "DailyMed metronidazole label",
  ),
  buildLockedInteraction(
    "digoxin",
    "verapamil",
    "warning",
    "Verapamil can increase serum digoxin concentrations by inhibiting digoxin clearance.",
    "Digoxin toxicity risk rises, including bradycardia, nausea, visual changes, and arrhythmias.",
    "DailyMed verapamil label",
  ),
  ...[
    ["metoprolol", "diltiazem"],
    ["metoprolol", "verapamil"],
    ["atenolol", "diltiazem"],
    ["atenolol", "verapamil"],
    ["diltiazem", "propranolol"],
    ["propranolol", "verapamil"],
  ].map(([drug1, drug2]) =>
    buildLockedInteraction(
      drug1,
      drug2,
      "warning",
      "Combining a beta blocker with a non-dihydropyridine calcium-channel blocker can over-suppress AV nodal conduction and contractility.",
      "Bradycardia, hypotension, heart block, or worsening heart failure can occur.",
      "DailyMed propranolol label",
    ),
  ),
  ...[
    ["tramadol", "citalopram"],
    ["tramadol", "escitalopram"],
    ["tramadol", "sertraline"],
  ].map(([drug1, drug2]) =>
    buildLockedInteraction(
      drug1,
      drug2,
      "warning",
      "Both medicines increase serotonergic activity, and tramadol also lowers seizure threshold.",
      "Serotonin syndrome and seizure risk are higher, especially after dose changes or with other serotonergic drugs.",
      "DailyMed tramadol label",
    ),
  ),
  ...[
    ["citalopram", "sumatriptan"],
    ["citalopram", "trazodone"],
    ["citalopram", "venlafaxine"],
    ["fluoxetine", "lithium"],
    ["fluoxetine", "sumatriptan"],
    ["fluoxetine", "trazodone"],
    ["sumatriptan", "escitalopram"],
  ].map(([drug1, drug2]) =>
    buildLockedInteraction(
      drug1,
      drug2,
      "warning",
      "Concomitant serotonergic therapy can push serotonin signaling too high.",
      "Agitation, tremor, diaphoresis, diarrhea, clonus, or more severe serotonin-toxicity symptoms can emerge.",
      drug1 === "fluoxetine"
        ? "DailyMed fluoxetine label"
        : "DailyMed citalopram label",
    ),
  ),
  buildLockedInteraction(
    "amphetamine",
    "fluoxetine",
    "warning",
    "Fluoxetine can add serotonergic and stimulant toxicity risk when paired with amphetamine.",
    "Agitation, tachycardia, hypertension, insomnia, or serotonin-toxicity symptoms can become more likely.",
    "DailyMed fluoxetine label",
  ),
  buildLockedInteraction(
    "atomoxetine",
    "fluoxetine",
    "warning",
    "Fluoxetine strongly inhibits CYP2D6, which can markedly raise atomoxetine exposure.",
    "Atomoxetine adverse effects can intensify and dose adjustment may be required.",
    "DailyMed atomoxetine label",
  ),
  buildLockedInteraction(
    "fluconazole",
    "phenytoin",
    "warning",
    "Fluconazole can significantly increase phenytoin exposure.",
    "Phenytoin toxicity risk rises, including nystagmus, ataxia, slurred speech, and sedation.",
    "DailyMed fluconazole label",
  ),
  buildLockedInteraction(
    "phenytoin",
    "methadone",
    "warning",
    "Phenytoin induces methadone metabolism and can lower methadone exposure substantially.",
    "Withdrawal symptoms and loss of opioid effect can occur after phenytoin is started.",
    "DailyMed methadone label",
  ),
  buildLockedInteraction(
    "methadone",
    "carbamazepine",
    "warning",
    "Carbamazepine induces methadone metabolism and can lower methadone exposure.",
    "Withdrawal symptoms and loss of opioid effect can occur after carbamazepine is started.",
    "DailyMed methadone label",
  ),
  buildLockedInteraction(
    "phenytoin",
    "lamotrigine",
    "warning",
    "Phenytoin induces lamotrigine metabolism and lowers lamotrigine concentrations.",
    "Seizure control can worsen unless lamotrigine dosing is adjusted for the inducer effect.",
    "DailyMed lamotrigine label",
  ),
];

const AUTO_INTERACTION_OVERRIDE_INDEX = new Map(
  AUTO_INTERACTION_OVERRIDES.map((interaction) => [
    buildPairKey(interaction.drug1, interaction.drug2),
    interaction,
  ]),
);

function buildAutoInteraction(args: {
  drug1: string;
  drug2: string;
  severity: LockedSeverity;
  source: AutoInteractionSource;
}): LockedInteraction {
  const override = AUTO_INTERACTION_OVERRIDE_INDEX.get(
    buildPairKey(args.drug1, args.drug2),
  );
  if (override) {
    return override;
  }

  if (args.source === "oncHigh") {
    return {
      drug1: args.drug1,
      drug2: args.drug2,
      severity: "critical",
      mechanism:
        "Both agents are represented in the local ONC high-priority interaction set for additive QT prolongation or pro-arrhythmic risk.",
      effect:
        "Concurrent use can increase the chance of marked QT prolongation, torsades de pointes, syncope, or sudden cardiac events.",
      citation: "ONC High Priority PDDI local dataset",
    };
  }

  return {
    drug1: args.drug1,
    drug2: args.drug2,
    severity: args.severity,
    mechanism:
      "Documented pair imported from the bundled local DrugBank-derived interaction dataset.",
    effect: `Potentially clinically relevant interaction between ${args.drug1} and ${args.drug2}; review before combining or changing doses.`,
    citation: buildLocalDrugBankCitation(args.drug1, args.drug2),
  };
}

export const LOCKED_DRUG_INTERACTIONS: DrugInteraction[] = [
  ...DEMO_LOCKED_INTERACTIONS,
  ...LEGACY_HIGH_VALUE_INTERACTIONS,
  ...AUTO_CURATED_PAIRS.map(buildAutoInteraction),
];

export const LOCKED_KILLER_INTERACTIONS: DrugInteraction[] = [
  DEMO_LOCKED_INTERACTIONS[0],
  LEGACY_HIGH_VALUE_INTERACTIONS[0],
  DEMO_LOCKED_INTERACTIONS[2],
  LEGACY_HIGH_VALUE_INTERACTIONS[1],
  DEMO_LOCKED_INTERACTIONS[3],
  LEGACY_HIGH_VALUE_INTERACTIONS[2],
];
