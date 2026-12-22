import Header from "@/components/layout/Header";
import TeamSection from "@/components/settings/TeamSection";
import WhiteLabelSection from "@/components/settings/WhiteLabelSection";
import TrackingSettingsSection from "@/components/settings/TrackingSettingsSection";
import AiEngineSection from "@/components/settings/AiEngineSection";
import AccountSection, { type AccountInfo } from "@/components/settings/AccountSection";
import { createClient } from "@/lib/supabase/server";
import { getUserOrgs, getOrgMembersWithProfiles } from "@/lib/supabase/organizations";
import type { OrgMemberWithProfile } from "@/lib/supabase/organizations";
import { resolveActiveOrg } from "@/lib/supabase/activeOrg";
import type { Organization } from "@/types/database";

async function getTeamData(): Promise<{ org: Organization; canManage: boolean; members: OrgMemberWithProfile[] } | null> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  if (!supabaseUrl.startsWith("http")) return null;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;

  const orgs = await getUserOrgs(supabase, user.id);
  const org = await resolveActiveOrg(orgs);
  if (!org) return null;

  const members = await getOrgMembersWithProfiles(supabase, org.id);
  const canManage = members.some((m) => m.user_id === user.id && (m.role === "owner" || m.role === "admin"));

  return { org, canManage, members };
}

async function getAccount(): Promise<AccountInfo | null> {
  if (!(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").startsWith("http")) return null;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: profile } = await supabase.from("profiles").select("full_name").eq("id", user.id).maybeSingle();
  const providers = (user.identities ?? []).map((i) => i.provider);
  return {
    userId: user.id,
    fullName: profile?.full_name ?? "",
    email: user.email ?? null,
    emailConfirmed: Boolean(user.email_confirmed_at),
    phone: user.phone || null,
    phoneConfirmed: Boolean(user.phone_confirmed_at),
    hasGoogle: providers.includes("google"),
    hasPassword: providers.includes("email"),
  };
}

export default async function SettingsPage() {
  const [team, account] = await Promise.all([getTeamData(), getAccount()]);

  return (
    <div>
      <Header title="Settings" />
      <div className="p-4 sm:p-6 max-w-2xl mx-auto space-y-6">
        {account && <AccountSection account={account} />}

        {team && <TeamSection orgId={team.org.id} canManage={team.canManage} members={team.members} />}
        {team && <TrackingSettingsSection org={team.org} canManage={team.canManage} />}
        {team?.canManage && <AiEngineSection />}
        {team && <WhiteLabelSection org={team.org} canManage={team.canManage} />}

        <div className="card space-y-4">
          <h2 className="font-bold text-white text-lg">Danger Zone</h2>
          <p className="text-[13.5px] leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            To delete your account and the data it holds, email{" "}
            <a href="mailto:support@deployra.in?subject=Delete%20my%20account" className="font-medium text-white underline underline-offset-2">support@deployra.in</a>{" "}
            from {account?.email ?? "your account's email address"}. We confirm by replying before anything is removed.
          </p>
        </div>
      </div>
    </div>
  );
}
