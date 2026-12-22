import type { LeadStatus } from "@/types/database";

// "qualified" is how the sales team tells the system a lead was a real
// buyer — it fires a QualifiedLead event back to Meta (see /api/leads/status).
export const DISPLAY_STATUSES: LeadStatus[] = ["new", "contacted", "qualified", "converted", "lost"];

/** Statuses meaning a person confirmed this is a real prospect. */
export const SALES_QUALIFIED_STATUSES: LeadStatus[] = ["qualified", "interested", "warm", "hot", "negotiation", "converted"];

export const STATUS_META: Record<LeadStatus, { label: string; color: string; bg: string }> = {
  new: { label: "New", color: "#5b5d66", bg: "rgba(23,23,28,0.06)" },
  contacted: { label: "Contacted", color: "#2c60d8", bg: "rgba(44,96,216,0.09)" },
  qualified: { label: "Qualified", color: "#4c40c8", bg: "rgba(91,79,224,0.1)" },
  interested: { label: "Interested", color: "#4c40c8", bg: "rgba(91,79,224,0.1)" },
  warm: { label: "Warm", color: "#a8640c", bg: "rgba(212,136,10,0.11)" },
  hot: { label: "Hot", color: "#c42a34", bg: "rgba(217,54,62,0.09)" },
  negotiation: { label: "Negotiation", color: "#a8640c", bg: "rgba(212,136,10,0.11)" },
  converted: { label: "Converted", color: "#08805a", bg: "rgba(14,159,110,0.1)" },
  lost: { label: "Lost", color: "#8a8b93", bg: "rgba(23,23,28,0.05)" },
};
