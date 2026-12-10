export const INQUIRY_SCREENING_CONFIG = {
  maxExternalUrls: 1,
  abuseTermsEn: ['scam', 'fraudster', 'idiot', 'bastard', 'spam-abuse'],
  abuseTermsHi: ['धोखाधड़ी', 'गाली', 'बकवास'],
};

export interface ScreeningResult {
  ok: boolean;
  rule?: 'TOO_MANY_URLS' | 'PHONE_NOT_ALLOWED' | 'EMAIL_NOT_ALLOWED' | 'ABUSE_TERM';
  message?: string;
}

export function screenInquiryMessage(
  message: string,
  config = INQUIRY_SCREENING_CONFIG,
): ScreeningResult {
  const urlMatches = message.match(/\b(?:https?:\/\/|www\.)\S+/gi) ?? [];
  if (urlMatches.length > config.maxExternalUrls) {
    return {
      ok: false,
      rule: 'TOO_MANY_URLS',
      message: 'Message rejected (Rule FR-INQ-09: external URLs): Do not include 2 or more external links in your inquiry message.',
    };
  }

  const emailRegex = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/;
  if (emailRegex.test(message)) {
    return {
      ok: false,
      rule: 'EMAIL_NOT_ALLOWED',
      message: 'Message rejected (Rule FR-INQ-09: embedded email): Do not include email addresses in the inquiry body. Contact details are shared safely upon acceptance.',
    };
  }

  // Matches Indian mobile numbers or 7+ digit phone sequences
  const phoneRegex = /(?:\+?\d[\s-]?){7,14}\d/;
  if (phoneRegex.test(message)) {
    return {
      ok: false,
      rule: 'PHONE_NOT_ALLOWED',
      message: 'Message rejected (Rule FR-INQ-09: embedded phone number): Do not include phone numbers in the inquiry body. Contact details are shared safely upon acceptance.',
    };
  }

  const lower = message.toLowerCase();
  const allAbuse = [...config.abuseTermsEn, ...config.abuseTermsHi];
  for (const term of allAbuse) {
    if (lower.includes(term.toLowerCase())) {
      return {
        ok: false,
        rule: 'ABUSE_TERM',
        message: 'Message rejected (Rule FR-INQ-09: respectful language): Please remove offensive or abusive language before submitting.',
      };
    }
  }

  return { ok: true };
}
