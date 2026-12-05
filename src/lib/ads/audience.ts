import { searchMetaInterests, pickBestInterest, findBusinessOwnerBehaviors, estimateMetaReach, buildMetaTargetingSpec, type AdSetTargeting } from "@/lib/ads/metaAds";

/** Below this, Meta can't deliver steadily and costs per result climb. */
export const MIN_B2B_AUDIENCE = 5000;

/** Resolves keyword queries (from the AI plan) to Meta interests, keeping only results that actually match the keyword. */
export async function resolveInterestQueries(
  accessToken: string,
  queries: string[],
): Promise<{ resolved: Array<{ id: string; name: string }>; unresolved: string[] }> {
  const resolved: Array<{ id: string; name: string }> = [];
  const unresolved: string[] = [];
  for (const q of queries.slice(0, 5)) {
    try {
      const best = pickBestInterest(q, await searchMetaInterests(accessToken, q));
      if (best && !resolved.some((r) => r.id === best.id)) resolved.push({ id: best.id, name: best.name });
      else if (!best) unresolved.push(q);
    } catch {
      unresolved.push(q);
    }
  }
  return { resolved, unresolved };
}

/**
 * The B2B layer: interests describe what someone likes (a car owner likes
 * "Auto parts" too); "small business owner"/"business page admin" is what
 * makes them a buyer. Only applied if the combined audience is still big
 * enough for Meta to deliver.
 */
export async function resolveBusinessLayer(
  accessToken: string,
  adAccountId: string,
  base: AdSetTargeting,
): Promise<{ behaviors: Array<{ id: string; name: string }>; note: string | null }> {
  let behaviors: Array<{ id: string; name: string }>;
  try {
    behaviors = await findBusinessOwnerBehaviors(accessToken);
  } catch {
    return { behaviors: [], note: "Couldn't load Meta's business-owner targeting, so the audience uses interests only." };
  }
  if (!behaviors.length) {
    return { behaviors: [], note: "Meta doesn't offer business-owner targeting for this ad account, so the audience uses interests only." };
  }

  const estimate = await estimateMetaReach(accessToken, adAccountId, buildMetaTargetingSpec({ ...base, businessBehaviors: behaviors })).catch(() => null);
  if (estimate && estimate.upper < MIN_B2B_AUDIENCE) {
    return {
      behaviors: [],
      note: `Limiting to business owners left only ~${estimate.upper.toLocaleString("en-IN")} people, too few for Meta to deliver, so the audience uses interests only. Add more cities to use the business-owner filter.`,
    };
  }
  return {
    behaviors,
    note: estimate ? null : "Couldn't get an audience-size estimate from Meta. Check the audience size in Ads Manager before activating.",
  };
}
