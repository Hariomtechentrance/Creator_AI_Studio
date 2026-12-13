// Google Tag Manager API v2, read-only (scope tagmanager.readonly). Lists the
// client's containers and audits the published version: which marketing tags
// exist, which are paused or never fire, and what is missing for ad tracking.

const GTM_API = "https://tagmanager.googleapis.com/tagmanager/v2";

async function gtmJson<T>(path: string, accessToken: string): Promise<T> {
  const res = await fetch(`${GTM_API}/${path}`, { headers: { Authorization: `Bearer ${accessToken}` } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message ?? `Tag Manager API error (${res.status})`);
  return data as T;
}

export interface GtmContainer {
  path: string;
  publicId: string;
  name: string;
  accountName: string;
  domains: string[];
}

export async function listGtmContainers(accessToken: string): Promise<GtmContainer[]> {
  const accounts = await gtmJson<{ account?: Array<{ path: string; name?: string }> }>("accounts", accessToken);
  const containers: GtmContainer[] = [];
  await Promise.all(
    (accounts.account ?? []).slice(0, 25).map(async (account) => {
      try {
        const data = await gtmJson<{ container?: Array<{ path: string; publicId: string; name?: string; domainName?: string[]; usageContext?: string[] }> }>(
          `${account.path}/containers`,
          accessToken,
        );
        for (const c of data.container ?? []) {
          if (c.usageContext && !c.usageContext.includes("web")) continue;
          containers.push({ path: c.path, publicId: c.publicId, name: c.name ?? c.publicId, accountName: account.name ?? "", domains: c.domainName ?? [] });
        }
      } catch {
        // No access to this account's containers.
      }
    }),
  );
  return containers;
}

type TagCategory = "ga4" | "google_ads_conversion" | "google_ads_remarketing" | "conversion_linker" | "meta_pixel" | "linkedin" | "universal_analytics" | "custom_html" | "other";

export interface GtmTagSummary {
  name: string;
  type: string;
  category: TagCategory;
  paused: boolean;
  firesOn: string[];
  ids: string[];
}

export interface GtmAudit {
  containerPath: string;
  publicId: string;
  versionName: string;
  versionId: string;
  tags: GtmTagSummary[];
  triggerCount: number;
  variableCount: number;
  unpublishedChanges: number;
  issues: Array<{ severity: "critical" | "warning" | "info"; title: string; detail: string }>;
}

interface GtmParameter {
  key?: string;
  value?: string;
  type?: string;
  list?: GtmParameter[];
  map?: GtmParameter[];
}

function flattenParams(params: GtmParameter[] | undefined): string {
  if (!params) return "";
  return params.map((p) => `${p.key ?? ""}=${p.value ?? ""} ${flattenParams(p.list)} ${flattenParams(p.map)}`).join(" ");
}

function categorize(type: string, name: string, paramText: string): TagCategory {
  const t = type.toLowerCase();
  const text = `${name} ${paramText}`.toLowerCase();
  if (t === "gaawc" || t === "gaawe" || (t === "googtag" && /\bg-[a-z0-9]{6,}/i.test(paramText))) return "ga4";
  if (t === "awct" || (t === "googtag" && /aw-\d+/i.test(paramText))) return "google_ads_conversion";
  if (t === "sp") return "google_ads_remarketing";
  if (t === "gclidw") return "conversion_linker";
  if (t === "ua") return "universal_analytics";
  if (t === "html") {
    if (text.includes("fbq(") || text.includes("fbevents.js")) return "meta_pixel";
    if (text.includes("_linkedin_partner_id") || text.includes("snap.licdn.com")) return "linkedin";
    return "custom_html";
  }
  if (t.startsWith("cvt_") && /facebook|meta pixel|fb pixel/.test(text)) return "meta_pixel";
  if (t.startsWith("cvt_") && /linkedin/.test(text)) return "linkedin";
  return "other";
}

export async function auditGtmContainer(accessToken: string, containerPath: string): Promise<GtmAudit> {
  const live = await gtmJson<{
    name?: string;
    containerVersionId?: string;
    container?: { publicId?: string };
    tag?: Array<{ name?: string; type?: string; paused?: boolean; firingTriggerId?: string[]; parameter?: GtmParameter[] }>;
    trigger?: Array<{ triggerId?: string; name?: string }>;
    variable?: unknown[];
  }>(`${containerPath}/versions:live`, accessToken);

  const triggerNames = new Map<string, string>([["2147479553", "All Pages"], ["2147479572", "Initialization - All Pages"], ["2147479573", "Consent Initialization - All Pages"]]);
  for (const t of live.trigger ?? []) if (t.triggerId) triggerNames.set(t.triggerId, t.name ?? t.triggerId);

  const tags: GtmTagSummary[] = (live.tag ?? []).map((tag) => {
    const paramText = flattenParams(tag.parameter);
    const ids = [...new Set([...(paramText.match(/\b(?:G|AW)-[A-Z0-9]{6,12}\b/gi) ?? []), ...(paramText.match(/fbq\([^)]*?(\d{10,20})/g) ?? []).map((m) => m.replace(/\D+/g, " ").trim().split(" ").pop() ?? "")])].filter(Boolean);
    return {
      name: tag.name ?? "(unnamed)",
      type: tag.type ?? "",
      category: categorize(tag.type ?? "", tag.name ?? "", paramText),
      paused: !!tag.paused,
      firesOn: (tag.firingTriggerId ?? []).map((id) => triggerNames.get(id) ?? id),
      ids,
    };
  });

  let unpublishedChanges = 0;
  try {
    const workspaces = await gtmJson<{ workspace?: Array<{ path: string }> }>(`${containerPath}/workspaces`, accessToken);
    for (const ws of workspaces.workspace ?? []) {
      const status = await gtmJson<{ workspaceChange?: unknown[] }>(`${ws.path}/status`, accessToken);
      unpublishedChanges += status.workspaceChange?.length ?? 0;
    }
  } catch {
    // Workspace status is optional detail.
  }

  const active = tags.filter((t) => !t.paused);
  const has = (c: TagCategory) => active.some((t) => t.category === c);
  const issues: GtmAudit["issues"] = [];

  if (!has("ga4")) issues.push({ severity: "critical", title: "No active GA4 tag in the published container", detail: "Website visits aren't being sent to Google Analytics from this container." });
  if (!has("meta_pixel")) issues.push({ severity: "warning", title: "No Meta Pixel tag", detail: "No Facebook/Meta pixel tag was found (custom HTML or template). Meta can't measure site visits or leads." });
  if (has("google_ads_conversion") && !has("conversion_linker")) {
    issues.push({ severity: "critical", title: "Google Ads conversion tag without a Conversion Linker", detail: "Without the Conversion Linker tag, Google Ads can lose the click ID and under-count conversions." });
  }
  const ua = tags.filter((t) => t.category === "universal_analytics");
  if (ua.length) issues.push({ severity: "warning", title: `${ua.length} Universal Analytics tag${ua.length === 1 ? "" : "s"} still in the container`, detail: "Universal Analytics stopped processing data in 2024. These tags do nothing and can be removed." });
  const paused = tags.filter((t) => t.paused);
  if (paused.length) issues.push({ severity: "info", title: `${paused.length} paused tag${paused.length === 1 ? "" : "s"}`, detail: paused.map((t) => t.name).slice(0, 6).join(", ") });
  const noTrigger = active.filter((t) => t.firesOn.length === 0);
  if (noTrigger.length) issues.push({ severity: "warning", title: `${noTrigger.length} tag${noTrigger.length === 1 ? " never fires" : "s never fire"}`, detail: `No firing trigger: ${noTrigger.map((t) => t.name).slice(0, 6).join(", ")}` });
  if (unpublishedChanges > 0) issues.push({ severity: "info", title: `${unpublishedChanges} unpublished change${unpublishedChanges === 1 ? "" : "s"} in GTM`, detail: "Someone edited the container but didn't publish. Those changes aren't live on the website." });

  return {
    containerPath,
    publicId: live.container?.publicId ?? "",
    versionName: live.name ?? "",
    versionId: live.containerVersionId ?? "",
    tags,
    triggerCount: live.trigger?.length ?? 0,
    variableCount: live.variable?.length ?? 0,
    unpublishedChanges,
    issues,
  };
}
