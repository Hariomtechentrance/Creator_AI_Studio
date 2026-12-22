import { createClient } from "@/lib/supabase/server";
import { isHeyGenConfigured, listAvatars, listVoices } from "@/lib/ai/heygen";

export async function GET() {
  // Signed-in users only: each call spends the HeyGen API key.
  if ((process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").startsWith("http")) {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return Response.json({ error: "Sign in required" }, { status: 401 });
  }

  if (!isHeyGenConfigured()) {
    return Response.json({ configured: false, avatars: [], voices: [] });
  }

  try {
    const [avatars, voices] = await Promise.all([listAvatars(), listVoices()]);
    return Response.json({ configured: true, avatars, voices });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Couldn't load HeyGen avatars/voices";
    return Response.json({ error: message }, { status: 500 });
  }
}
