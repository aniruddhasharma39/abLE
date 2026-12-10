export interface ModerationScreenResult {
  flagged: boolean;
  reasons: string[];
}

export interface ContentModerationScreener {
  screenTextFields(fields: Record<string, string | undefined>): Promise<ModerationScreenResult>;
}

const FLAGGED_PATTERNS: Array<{ regex: RegExp; reason: string }> = [
  { regex: /\[FLAG\]|spam-hold/i, reason: 'Content triggered automated moderation test rule.' },
  { regex: /\bupi:\/\/|paytm\.me|gpay\.link\b/i, reason: 'External payment link detected (violates non-transactional policy).' },
  { regex: /\b(scam|fraudulent|hate-speech)\b/i, reason: 'Prohibited keyword detected.' },
];

export const devContentScreener: ContentModerationScreener = {
  async screenTextFields(fields: Record<string, string | undefined>): Promise<ModerationScreenResult> {
    const reasons: string[] = [];
    for (const [key, value] of Object.entries(fields)) {
      if (!value) continue;
      for (const rule of FLAGGED_PATTERNS) {
        if (rule.regex.test(value)) {
          reasons.push(`${key}: ${rule.reason}`);
        }
      }
    }
    return { flagged: reasons.length > 0, reasons };
  },
};
