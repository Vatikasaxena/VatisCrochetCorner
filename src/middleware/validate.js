import { validationResult } from 'express-validator';

export function handleValidation(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(422).json({
      message: 'Please check the submitted details.',
      errors: errors.array().map((e) => ({ field: e.path, message: e.msg })),
    });
  }
  return next();
}

export function slugify(text) {
  return String(text || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

export function parseVariantPriceOverride(value) {
  if (value === undefined || value === null || value === '') return null;
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Number(num.toFixed(2));
}

export function resolveUnitPrice(product, variant) {
  const override = parseVariantPriceOverride(variant?.price_override_inr);
  if (override !== null) return override;
  return Number(product?.price_inr || 0);
}

/**
 * Builds clean SEO/SMO metadata for a product, preserving explicit admin overrides
 * and auto-generating sensible title, description, and deduped keywords when blank.
 */
export function buildProductSeoMetadata({
  name = '',
  categoryName = '',
  shortDescription = '',
  description = '',
  primaryColor = '',
  variants = [],
  sizeLabel = '',
  material = '',
  metaTitle = '',
  metaDescription = '',
  metaKeywords = '',
} = {}) {
  const clean = (v) => String(v || '').replace(/\s+/g, ' ').trim();
  const productName = clean(name);
  const resolvedTitle = (clean(metaTitle) || (productName ? `${productName} | Vati's Craft Lab` : "Vati's Craft Lab")).slice(0, 200);

  const rawDesc = clean(metaDescription) || clean(shortDescription) || clean(description);
  const resolvedDescription = (rawDesc || `${productName} handmade in India by Vati's Craft Lab.`).slice(0, 300);

  const customKeywords = clean(metaKeywords);
  const generatedParts = [
    productName,
    clean(categoryName),
    clean(primaryColor),
    clean(sizeLabel),
    ...(Array.isArray(variants)
      ? variants.flatMap((v) => [clean(v?.color_name), clean(v?.size_label)])
      : []),
    clean(material),
    "Vati's Craft Lab",
    "Vati's Crochet Corner",
    'handmade in India',
  ].filter(Boolean);

  const seen = new Set();
  const keywordTokens = [];
  const sourceTokens = customKeywords
    ? [...customKeywords.split(','), ...generatedParts]
    : generatedParts;

  for (const token of sourceTokens) {
    const t = clean(token);
    if (!t) continue;
    const key = t.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    keywordTokens.push(t);
  }

  return {
    meta_title: resolvedTitle,
    meta_description: resolvedDescription,
    meta_keywords: keywordTokens.join(', ').slice(0, 500) || null,
  };
}
