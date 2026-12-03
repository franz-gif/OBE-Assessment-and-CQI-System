// BSIT Student Outcomes and performance indicators, as printed in the SO Assessment Reports, S.Y. 2025-2026.
// Current set = 2nd Sem S.Y. 2025-2026. Older sets are kept inactive so earlier reports still match.
export type PiSeed = { code: string | null; statement: string; active?: boolean; note?: string };
export type SoSeed = { number: number; statement: string; pis: PiSeed[] };

const OLD_1ST = "Used in 1st Sem SY 2025-2026";

export const OUTCOMES: SoSeed[] = [
  {
    number: 1,
    statement:
      "Analyze a complex computing problem and to apply principles of computing and other relevant disciplines to identify solutions.",
    pis: [
      { code: null, statement: "Analyze a complex computing problem" },
      { code: null, statement: "Apply principles of computing and other relevant disciplines to identify solutions" },
    ],
  },
  {
    number: 2,
    statement:
      "Design, implement, and evaluate a computing-based solution to meet a given set of computing requirements in the context of the program’s discipline.",
    pis: [
      { code: "2.1.a", statement: "Perform problem definition, data gathering, and systems analysis" },
      { code: "2.1.b", statement: "Design system models and its components" },
      { code: "2.2", statement: "Develop and implement a computing-based solution" },
      { code: "2.3", statement: "Evaluate a computing-based solution" },
    ],
  },
  {
    number: 3,
    statement: "Communicate effectively in a variety of professional contexts.",
    pis: [
      { code: null, statement: "Write using appropriate technical style format suitable for a variety of professional contexts" },
      { code: null, statement: "Use appropriate graphics to enhance the quality of reports" },
      { code: null, statement: "Use correct grammar in both oral and written communication" },
      { code: null, statement: "Use proper gestures, facial expressions, and clear speech for effective oral communication" },
    ],
  },
  {
    number: 4,
    statement:
      "Recognize professional responsibilities and make informed judgments in computing practice based on legal and ethical principles.",
    pis: [
      { code: "4.1", statement: "Recognize professional responsibilities" },
      { code: "4.2", statement: "Make informed judgments in computing practice based on legal and ethical principles" },
      { code: "1.a", statement: "Knowledge of ethical, legal, and social implications of computing", active: false, note: OLD_1ST },
      { code: "1.b", statement: "Impact of computing practices in society", active: false, note: OLD_1ST },
      { code: "2.", statement: "Make informed judgments in computing practice based on legal and ethical principles", active: false, note: OLD_1ST },
    ],
  },
  {
    number: 5,
    statement:
      "Function effectively as a member or leader of a team engaged in activities appropriate to the program’s discipline.",
    pis: [
      { code: "5.1", statement: "Function effectively as a member engaged in activities appropriate to the program’s discipline" },
      { code: "5.2", statement: "Function effectively as a leader engaged in activities appropriate to the program’s discipline" },
    ],
  },
  {
    number: 6,
    statement:
      "Use systemic approaches to select, develop, apply, integrate, and administer secure computing technologies to accomplish user goals.",
    pis: [
      { code: "6.1", statement: "Identify systematic approaches to determine user needs and requirements" },
      { code: "6.2", statement: "Select, develop, apply, integrate, and administer secure computing technologies" },
      { code: null, statement: "Select an approach to a secure computing solution", active: false, note: `${OLD_1ST} (IT Assessment Plan set)` },
      { code: null, statement: "Develop and apply secure computing technologies to IT solutions", active: false, note: `${OLD_1ST} (IT Assessment Plan set)` },
      { code: null, statement: "Integrate and administer a secure computing solution", active: false, note: `${OLD_1ST} (IT Assessment Plan set)` },
      { code: null, statement: "Communicate effectively with the user in order to obtain requirements", active: false, note: "Used by CIT 403 in 2nd Sem SY 2025-2026 (flagged as non-standard)" },
      { code: null, statement: "Analyze the user’s requirements to ensure completeness and appropriateness", active: false, note: "Used by CIT 403 in 2nd Sem SY 2025-2026 (flagged as non-standard)" },
      { code: null, statement: "Convert user requirements into technical specifications", active: false, note: "Used by CIT 403 in 2nd Sem SY 2025-2026 (flagged as non-standard)" },
    ],
  },
];
