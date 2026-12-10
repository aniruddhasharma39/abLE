const CONSONANTS: Record<string, string> = {
  'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'ng',
  'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ञ': 'ny',
  'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n',
  'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n',
  'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm',
  'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'v',
  'श': 'sh', 'ष': 'sh', 'स': 's', 'ह': 'h',
  'क़': 'q', 'ख़': 'kh', 'ग़': 'gh', 'ज़': 'z', 'फ़': 'f', 'ड़': 'r', 'ढ़': 'rh',
};

const INDEPENDENT_VOWELS: Record<string, string> = {
  'अ': 'a', 'आ': 'aa', 'इ': 'i', 'ई': 'ee', 'उ': 'u', 'ऊ': 'oo',
  'ऋ': 'ri', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au',
  'ऑ': 'o', 'ऍ': 'e',
};

const MATRAS: Record<string, string> = {
  'ा': 'a', 'ि': 'i', 'ी': 'i', 'ु': 'u', 'ू': 'u',
  'ृ': 'ri', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au',
  'ॉ': 'o', 'ॅ': 'e',
};

const HALANT = '्';
const ANUSVARA = new Set(['ं', 'ँ']);
const NUKTA = '़';

export function hasDevanagari(text: string): boolean {
  return /[\u0900-\u097F]/.test(text);
}

/**
 * Transliterates Devanagari text to approximate Roman characters (e.g. गुलाब -> gulab).
 */
export function transliterateDevanagariToLatin(input: string): string {
  const chars = Array.from(input.normalize('NFC'));
  let out = '';

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i]!;
    if (INDEPENDENT_VOWELS[ch]) {
      out += INDEPENDENT_VOWELS[ch];
      continue;
    }

    // Handle nukta combinations
    const next = chars[i + 1];
    let consonant = CONSONANTS[ch];
    if (next === NUKTA && CONSONANTS[ch + NUKTA]) {
      consonant = CONSONANTS[ch + NUKTA];
      i++;
    }

    if (consonant) {
      const after = chars[i + 1];
      if (after === HALANT) {
        out += consonant;
        i++;
      } else if (after && MATRAS[after]) {
        out += consonant + MATRAS[after];
        i++;
      } else {
        const atWordEnd = !after || !/[\u0900-\u097F]/.test(after);
        out += atWordEnd ? consonant : `${consonant}a`;
      }
      continue;
    }

    if (ANUSVARA.has(ch)) {
      out += 'n';
      continue;
    }
    if (MATRAS[ch]) {
      out += MATRAS[ch];
      continue;
    }
    if (ch === 'ः') {
      out += 'h';
      continue;
    }
    out += ch;
  }

  return out.toLowerCase().replace(/\s+/g, ' ').trim();
}

const BILINGUAL_EQUIVALENTS: Array<string[]> = [
  ['chocolate', 'chocolates', 'चॉकलेट', 'choklet', 'choclate'],
  ['gulab', 'गुलाब', 'rose'],
  ['pottery', 'पॉटरी', 'मिट्टी', 'mitti', 'ceramic'],
  ['candle', 'candles', 'मोमबत्ती', 'mombatti'],
  ['gift', 'gifts', 'hamper', 'hampers', 'उपहार', 'uphar', 'upahaar'],
  ['painting', 'paintings', 'चित्रकला', 'chitrakala'],
  ['art', 'craft', 'कला', 'शिल्प', 'kala', 'shilp'],
  ['decoration', 'decor', 'सजावट', 'sajavat'],
  ['food', 'खाद्य', 'khadya', 'snacks', 'chips', 'चिप्स'],
  ['singing', 'गायन', 'gayan', 'vocal', 'music', 'संगीत', 'sangeet'],
  ['dancing', 'dance', 'नृत्य', 'nritya', 'nrity'],
  ['anchoring', 'emcee', 'एंकरिंग', 'मंच'],
  ['sitar', 'सितार', 'sitaar'],
  ['braille', 'ब्रेल', 'brel'],
];

const SYNONYM_MAP = new Map<string, string[]>();
for (const group of BILINGUAL_EQUIVALENTS) {
  for (const term of group) {
    SYNONYM_MAP.set(term, group);
  }
}

export function expandSearchTerms(rawQuery: string): string[] {
  const cleaned = rawQuery.trim().toLowerCase();
  if (!cleaned) return [];

  const tokens = cleaned.split(/\s+/).filter(Boolean);
  const expanded = new Set<string>([cleaned]);

  for (const token of tokens) {
    expanded.add(token);
    if (hasDevanagari(token)) {
      const latin = transliterateDevanagariToLatin(token);
      if (latin) expanded.add(latin);
    }
    const group = SYNONYM_MAP.get(token);
    if (group) {
      for (const eq of group) {
        expanded.add(eq);
        if (hasDevanagari(eq)) {
          const latin = transliterateDevanagariToLatin(eq);
          if (latin) expanded.add(latin);
        }
      }
    }
  }

  return Array.from(expanded);
}

export function buildSearchableText(parts: Array<string | null | undefined>): string {
  const joined = parts.filter(Boolean).join(' ');
  const transliterated = hasDevanagari(joined) ? transliterateDevanagariToLatin(joined) : '';
  return `${joined} ${transliterated}`.toLowerCase().replace(/\s+/g, ' ').trim();
}

export function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  const prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  const curr = new Array<number>(b.length + 1);

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1]! + 1, prev[j]! + 1, prev[j - 1]! + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j]!;
  }
  return prev[b.length]!;
}

/**
 * Checks typo-tolerant match: edit distance <= 1 for query terms >= 5 characters (FR-SRCH-01).
 */
export function matchesWithTypoTolerance(queryTerm: string, targetText: string): boolean {
  const q = queryTerm.trim().toLowerCase();
  const text = targetText.toLowerCase();
  if (!q) return true;
  if (text.includes(q)) return true;
  if (q.length < 5) return false;
  const words = text.split(/[\s,.;:!?()|/\\-]+/).filter((w) => w.length >= 4);
  return words.some((w) => Math.abs(w.length - q.length) <= 1 && levenshteinDistance(q, w) <= 1);
}
