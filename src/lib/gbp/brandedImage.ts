import sharp from "sharp";

// Turns the owner's real product/service photo into a post graphic: the photo
// stays exactly as taken (no AI changes to the product), with a headline band,
// the business name and a brand-colour accent on top. Google shows post
// images at roughly 4:3, so the output is 1200×900.

const WIDTH = 1200;
const HEIGHT = 900;

function escapeXml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}

/** Greedy word wrap to at most `maxLines` lines of `maxChars`. */
function wrap(text: string, maxChars: number, maxLines: number): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length <= maxChars) current = next;
    else {
      if (current) lines.push(current);
      current = word.slice(0, maxChars);
    }
    if (lines.length === maxLines) break;
  }
  if (lines.length < maxLines && current) lines.push(current);
  if (lines.length === maxLines && words.join(" ").length > lines.join(" ").length) {
    lines[maxLines - 1] = `${lines[maxLines - 1].slice(0, maxChars - 1).trimEnd()}…`;
  }
  return lines;
}

function safeColor(color: string | null | undefined): string {
  return color && /^#[0-9a-f]{6}$/i.test(color) ? color : "#7c3aed";
}

export async function makeBrandedPostImage(photo: Buffer, options: { headline: string; businessName: string; accentColor?: string | null }): Promise<Buffer> {
  const accent = safeColor(options.accentColor);
  const lines = wrap(options.headline || options.businessName, 26, 2);
  const fontSize = 62;
  const lineHeight = 74;
  const nameY = HEIGHT - 48;
  const lastLineY = nameY - 58;
  const firstLineY = lastLineY - (lines.length - 1) * lineHeight;
  const barY = firstLineY - fontSize - 18;

  const svg = `<svg width="${WIDTH}" height="${HEIGHT}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="shade" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0.45" stop-color="#000" stop-opacity="0"/>
      <stop offset="1" stop-color="#000" stop-opacity="0.82"/>
    </linearGradient>
  </defs>
  <rect width="${WIDTH}" height="${HEIGHT}" fill="url(#shade)"/>
  <rect x="60" y="${barY}" width="96" height="10" rx="5" fill="${accent}"/>
  ${lines
    .map(
      (line, i) =>
        `<text x="60" y="${firstLineY + i * lineHeight}" font-family="Helvetica, Arial, 'DejaVu Sans', sans-serif" font-size="${fontSize}" font-weight="700" fill="#ffffff">${escapeXml(line)}</text>`,
    )
    .join("\n  ")}
  <text x="60" y="${nameY}" font-family="Helvetica, Arial, 'DejaVu Sans', sans-serif" font-size="30" font-weight="600" fill="#ffffff" fill-opacity="0.85">${escapeXml(options.businessName.slice(0, 60))}</text>
</svg>`;

  return sharp(photo)
    .rotate() // respect the phone's orientation flag
    .resize(WIDTH, HEIGHT, { fit: "cover", position: sharp.strategy.attention })
    .composite([{ input: Buffer.from(svg), top: 0, left: 0 }])
    .jpeg({ quality: 88 })
    .toBuffer();
}

/** Loads one of this business's uploaded files (already checked with isOwnMediaUrl). */
export async function downloadOwnMedia(url: string, maxBytes = 20 * 1024 * 1024): Promise<Buffer> {
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`Couldn't read the uploaded photo (${res.status})`);
  const length = Number(res.headers.get("content-length") ?? 0);
  if (length > maxBytes) throw new Error("The photo is too large (20 MB max)");
  const buffer = Buffer.from(await res.arrayBuffer());
  if (buffer.length > maxBytes) throw new Error("The photo is too large (20 MB max)");
  return buffer;
}
