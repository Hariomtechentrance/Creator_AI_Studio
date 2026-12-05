/**
 * Landing-page qualifying questions — the per-page filter that separates a
 * real buyer from a curious scroller before they become a lead. Isomorphic:
 * the public form, the page editor and /api/public/lead-capture all use it.
 */

export interface QualifyingField {
  key: string;
  label: string;
  type: "text" | "select";
  options?: string[];
  /** Answers that mean "not a buyer" (e.g. "Individual – for my own car"). The lead is still saved, but tagged and kept out of Meta's optimisation signal. */
  disqualifyOptions?: string[];
  /** Also copy the answer into leads.company. */
  mapsTo?: "company";
}

export const LEAD_TAG_DISQUALIFIED = "disqualified";
export const LEAD_TAG_SPAM = "suspected-spam";

export const MAX_QUALIFYING_FIELDS = 5;

const COMPANY_KEYS = new Set(["company", "company_name", "business_name", "shop_name", "dealership_name", "workshop_name"]);

export function parseQualifyingFields(raw: unknown): QualifyingField[] {
  if (!Array.isArray(raw)) return [];
  const fields: QualifyingField[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const f = item as Record<string, unknown>;
    if (typeof f.key !== "string" || typeof f.label !== "string" || !f.key.trim() || !f.label.trim()) continue;
    const type = f.type === "select" ? "select" : "text";
    const options = Array.isArray(f.options) ? f.options.filter((o): o is string => typeof o === "string" && !!o.trim()) : [];
    const disqualifyOptions = Array.isArray(f.disqualifyOptions)
      ? f.disqualifyOptions.filter((o): o is string => typeof o === "string" && options.includes(o))
      : [];
    fields.push({
      key: f.key,
      label: f.label,
      type,
      ...(type === "select" ? { options, disqualifyOptions } : {}),
      ...(f.mapsTo === "company" ? { mapsTo: "company" as const } : {}),
    });
  }
  return fields;
}

export interface QualificationResult {
  /** Answers keyed by the question's label, so they read naturally in the lead detail view. */
  answers: Record<string, string>;
  missing: string[];
  invalid: string[];
  disqualifiedBy: { label: string; answer: string } | null;
  company: string | null;
  answered: number;
  total: number;
}

export function evaluateQualification(fields: QualifyingField[], rawAnswers: unknown): QualificationResult {
  const input = rawAnswers && typeof rawAnswers === "object" ? (rawAnswers as Record<string, unknown>) : {};
  const result: QualificationResult = { answers: {}, missing: [], invalid: [], disqualifiedBy: null, company: null, answered: 0, total: fields.length };

  for (const field of fields) {
    const value = typeof input[field.key] === "string" ? (input[field.key] as string).trim().slice(0, 200) : "";
    if (!value) {
      result.missing.push(field.label);
      continue;
    }
    if (field.type === "select" && !(field.options ?? []).includes(value)) {
      result.invalid.push(field.label);
      continue;
    }
    result.answered += 1;
    result.answers[field.label] = value;
    if (field.type === "select" && (field.disqualifyOptions ?? []).includes(value) && !result.disqualifiedBy) {
      result.disqualifiedBy = { label: field.label, answer: value };
    }
    if (field.mapsTo === "company" || COMPANY_KEYS.has(field.key)) result.company = value;
  }
  return result;
}

export function isUnqualifiedLead(tags: string[] | null | undefined): boolean {
  return !!tags && (tags.includes(LEAD_TAG_DISQUALIFIED) || tags.includes(LEAD_TAG_SPAM));
}

/** Starter questions for a page selling to businesses — every label and option stays editable. */
export function b2bPresetFields(): QualifyingField[] {
  return [
    {
      key: "buyer_type",
      label: "Which best describes you?",
      type: "select",
      options: [
        "Business owner / proprietor",
        "Dealer / distributor / retailer",
        "Workshop / service centre",
        "Purchase / procurement manager",
        "Individual – for personal use",
      ],
      disqualifyOptions: ["Individual – for personal use"],
    },
    { key: "business_name", label: "Business / shop name", type: "text", mapsTo: "company" },
    {
      key: "monthly_volume",
      label: "Expected monthly requirement",
      type: "select",
      options: ["1–5 units", "6–20 units", "20+ units", "Just checking prices"],
      disqualifyOptions: [],
    },
  ];
}
