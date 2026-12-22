"use client";

import { useState } from "react";
import Header from "@/components/layout/Header";
import AdCampaignBuilder from "@/components/ad-campaign/AdCampaignBuilder";
import GoogleSearchBuilder, { type LandingPageOption } from "@/components/ad-campaign/GoogleSearchBuilder";
import type { SocialAccount } from "@/types/database";

type Channel = "meta" | "google";

export default function AdCampaignTabs({
  orgId,
  connectedPlatforms,
  landingPages,
  website,
}: {
  orgId: string | null;
  connectedPlatforms: SocialAccount["platform"][];
  landingPages: LandingPageOption[];
  website: string | null;
}) {
  const googleAdsConnected = connectedPlatforms.includes("google_ads");
  const metaConnected = connectedPlatforms.includes("facebook") && connectedPlatforms.includes("meta_ads");
  // Open on whichever channel is connected; Meta when both or neither are.
  const [channel, setChannel] = useState<Channel>(!metaConnected && googleAdsConnected ? "google" : "meta");

  return (
    <div>
      <Header title="Run an Ad Campaign" />
      {orgId && (
        <div className="px-6 pt-6 max-w-3xl mx-auto">
          <div className="inline-flex rounded-xl p-1" style={{ background: "rgba(23,23,28,0.04)", border: "1px solid var(--border)" }}>
            {([
              { id: "meta", label: "Facebook & Instagram" },
              { id: "google", label: "Google Search" },
            ] as const).map((t) => (
              <button
                key={t.id}
                onClick={() => setChannel(t.id)}
                className="px-4 py-2 rounded-lg text-xs font-semibold transition-all"
                style={{ background: channel === t.id ? "rgba(104,92,232,0.25)" : "transparent", color: channel === t.id ? "#3a2fa8" : "var(--text-muted)" }}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
      )}
      {channel === "meta" || !orgId ? (
        <AdCampaignBuilder orgId={orgId} connectedPlatforms={connectedPlatforms} embedded />
      ) : (
        <div className="p-4 sm:p-6 max-w-3xl mx-auto">
          <GoogleSearchBuilder orgId={orgId} googleAdsConnected={googleAdsConnected} landingPages={landingPages} website={website} />
        </div>
      )}
    </div>
  );
}
