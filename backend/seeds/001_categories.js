/**
 * Idempotent category taxonomy seed (FR-CAT-03, FR-CAT-06, 7.8 Categories).
 * Loaded from PostgreSQL at runtime rather than hard-coded in client logic.
 */

export const INITIAL_CATEGORIES = [
  {
    category_id: '11111111-1111-4111-8111-111111111101',
    type: 'PRODUCT',
    slug: 'chocolates',
    name_en: 'Chocolates',
    name_hi: 'चॉकलेट',
  },
  {
    category_id: '11111111-1111-4111-8111-111111111102',
    type: 'PRODUCT',
    slug: 'gift-hampers',
    name_en: 'Gift Hampers',
    name_hi: 'गिफ्ट हैम्पर्स',
  },
  {
    category_id: '11111111-1111-4111-8111-111111111103',
    type: 'PRODUCT',
    slug: 'paintings',
    name_en: 'Paintings',
    name_hi: 'पेंटिंग्स',
  },
  {
    category_id: '11111111-1111-4111-8111-111111111104',
    type: 'PRODUCT',
    slug: 'art-and-craft',
    name_en: 'Art & Craft',
    name_hi: 'कला एवं शिल्प',
  },
  {
    category_id: '11111111-1111-4111-8111-111111111105',
    type: 'PRODUCT',
    slug: 'decoration-items',
    name_en: 'Decoration Items',
    name_hi: 'सजावट की वस्तुएँ',
  },
  {
    category_id: '11111111-1111-4111-8111-111111111106',
    type: 'PRODUCT',
    slug: 'food-products',
    name_en: 'Food Products',
    name_hi: 'खाद्य उत्पाद',
  },
  {
    category_id: '22222222-2222-4222-8222-222222222201',
    type: 'SERVICE',
    slug: 'anchoring',
    name_en: 'Anchoring',
    name_hi: 'मंच संचालन (एंकरिंग)',
  },
  {
    category_id: '22222222-2222-4222-8222-222222222202',
    type: 'SERVICE',
    slug: 'singing',
    name_en: 'Singing',
    name_hi: 'गायन',
  },
  {
    category_id: '22222222-2222-4222-8222-222222222203',
    type: 'SERVICE',
    slug: 'dancing',
    name_en: 'Dancing',
    name_hi: 'नृत्य',
  },
  {
    category_id: '22222222-2222-4222-8222-222222222204',
    type: 'SERVICE',
    slug: 'instrumental',
    name_en: 'Instrumental',
    name_hi: 'वाद्य संगीत',
  },
  {
    category_id: '22222222-2222-4222-8222-222222222205',
    type: 'SERVICE',
    slug: 'mimicry',
    name_en: 'Mimicry',
    name_hi: 'मिमिक्री',
  },
  {
    category_id: '22222222-2222-4222-8222-222222222206',
    type: 'SERVICE',
    slug: 'stand-up',
    name_en: 'Stand-up',
    name_hi: 'स्टैंड-अप कॉमेडी',
  },
  {
    category_id: '22222222-2222-4222-8222-222222222207',
    type: 'SERVICE',
    slug: 'photography',
    name_en: 'Photography',
    name_hi: 'फ़ोटोग्राफ़ी',
  },
];

export async function seed(knex) {
  for (const cat of INITIAL_CATEGORIES) {
    await knex('categories')
      .insert({
        ...cat,
        active: true,
      })
      .onConflict('slug')
      .merge({
        type: cat.type,
        name_en: cat.name_en,
        name_hi: cat.name_hi,
        active: true,
        updated_at: knex.fn.now(),
      });
  }
}
