export interface CaptchaChallenge {
  challengeId: string;
  promptKey: string;
  promptParams: Record<string, number>;
}

export interface CaptchaProvider {
  createChallenge(): CaptchaChallenge;
  verifyChallenge(challengeId: string, answer: string): boolean;
}

export function createAccessibleCaptchaProvider(): CaptchaProvider {
  const store = new Map<string, number>();

  return {
    createChallenge(): CaptchaChallenge {
      const a = Math.floor(Math.random() * 9) + 1;
      const b = Math.floor(Math.random() * 9) + 1;
      const challengeId = crypto.randomUUID();
      store.set(challengeId, a + b);
      return {
        challengeId,
        promptKey: 'captcha.additionPrompt',
        promptParams: { a, b },
      };
    },
    verifyChallenge(challengeId: string, answer: string): boolean {
      const expected = store.get(challengeId);
      if (expected === undefined) return false;
      store.delete(challengeId);
      return Number(answer.trim()) === expected;
    },
  };
}
