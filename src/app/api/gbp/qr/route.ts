import type { NextRequest } from "next/server";
import QRCode from "qrcode";
import { requireGbpAccount } from "@/lib/gbp/access";
import { getSettings } from "@/lib/gbp/service";

/** PNG QR code of the profile's "write a review" link, for the counter, receipts and packaging. */
export async function GET(request: NextRequest) {
  const access = await requireGbpAccount(request.nextUrl.searchParams.get("accountId"));
  if (!access.ok) return access.response;
  const settings = await getSettings(access.admin, access.account);
  if (!settings.review_link) return Response.json({ error: "The review link isn't known yet" }, { status: 404 });

  const png = await QRCode.toBuffer(settings.review_link, { type: "png", width: 800, margin: 2, errorCorrectionLevel: "M" });
  return new Response(new Uint8Array(png), {
    headers: {
      "Content-Type": "image/png",
      "Content-Disposition": `inline; filename="google-review-qr.png"`,
      "Cache-Control": "private, max-age=3600",
    },
  });
}
