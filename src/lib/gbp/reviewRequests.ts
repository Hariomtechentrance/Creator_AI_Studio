/** Days before the same customer can be asked for a review again. */
export const ASK_AGAIN_AFTER_DAYS = 90;

/**
 * The "please review us" message. It goes to every customer and asks for an
 * honest review — filtering for happy customers or offering rewards breaks
 * Google's review policy and can get reviews removed.
 */
export function reviewRequestMessage(firstName: string, businessName: string, link: string): string {
  return `Hi ${firstName || "there"}, thank you for choosing ${businessName}! If you have a minute, we'd really appreciate an honest review on Google — it helps other people find us: ${link}`;
}
