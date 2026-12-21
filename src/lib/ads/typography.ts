// AI models often write typographic look-alikes (non-breaking hyphens, thin
// spaces) that the ad-card font has no glyph for, which print as empty boxes
// on the image. Pure.

/** Plain hyphens and spaces in place of their look-alikes. Safe for any ad text. */
export function plainTypography(text: string): string {
  return text
    .replace(/[\u2010\u2011\u2012\u2212]/g, "-")
    .replace(/[\u00a0\u2007\u202f\u2009\u200a]/g, " ")
    .replace(/[\u200b\u200c\u200d\u2060\ufeff]/g, "");
}

/** Text the ad-card image can draw: plain typography and no emoji (the font has none). */
export function drawableText(text: string): string {
  return plainTypography(text)
    .replace(/[\p{Extended_Pictographic}\ufe0f]/gu, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}
