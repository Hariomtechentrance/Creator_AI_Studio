import type { LeadSource } from "@/types/database";

const HIGH_INTENT_SOURCES: LeadSource[] = ["website", "referral", "qr"];

export interface ScoreInput {
  email?: string | null;
  phone?: string | null;
  company?: string | null;
  location?: string | null;
  source: LeadSource;
  /** Landing-page qualifying questions, when the lead came through a page that has them. */
  qualification?: { answered: number; total: number; disqualifiedBy: { label: string; answer: string } | null };
  /** Submitted faster than a person can fill the form — almost always a bot. */
  suspectedSpam?: boolean;
}

/**
 * Explainable heuristic score. The qualifying answers carry the most weight:
 * before they were counted, every landing-page lead scored exactly 55 and
 * real buyers were indistinguishable from junk.
 */
export function scoreLead(input: ScoreInput): { score: number; reason: string } {
  if (input.suspectedSpam) {
    return { score: 5, reason: "Suspected spam: the form was submitted faster than a person can fill it." };
  }

  let score = 20;
  const reasons: string[] = [];

  if (input.email) {
    score += 15;
    reasons.push("has email");
  }
  if (input.phone) {
    score += 20;
    reasons.push("has phone");
  }
  if (input.company) {
    score += 15;
    reasons.push("gave a business name");
  }
  if (input.location) {
    score += 5;
    reasons.push("gave a city");
  }
  if (HIGH_INTENT_SOURCES.includes(input.source)) {
    score += 10;
    reasons.push(`came via ${input.source}`);
  } else if (input.source === "csv") {
    score += 5;
  }

  const q = input.qualification;
  if (q && q.total > 0) {
    if (q.disqualifiedBy) {
      return {
        score: Math.min(score, 15),
        reason: `Not a fit: answered "${q.disqualifiedBy.answer}" to "${q.disqualifiedBy.label}".`,
      };
    }
    score += Math.round((15 * q.answered) / q.total);
    reasons.push(`answered ${q.answered}/${q.total} qualifying questions`);
  }

  score = Math.min(100, score);
  const reason = reasons.length > 0 ? `Scored on: ${reasons.join(", ")}.` : "Limited signal available yet.";
  return { score, reason };
}
