# Marketing, SEO, SMO & AI Search (GEO) Playbook

> **Brand:** Vati's Craft Lab (`Vati's Crochet Corner`)  
> **Live Domain:** `https://www.vatiscraftlab.in`  
> **Purpose:** Complete record of everything built and configured for search visibility, social sharing, AI chatbot recommendations, analytics, and organic growth — written as a **reusable blueprint** you can follow to scale this store **or replicate on any future website**.

---

## 1. Current Infrastructure & Cost Baseline

| Layer | Service | Repo / Host | Ongoing Cost |
|---|---|---|---|
| **Custom Domain** | GoDaddy (`.in`) | `vatiscraftlab.in` → `www.vatiscraftlab.in` | ₹116.82 Year 1 (skip paid upsells!) |
| **Frontend (UI)** | Vercel (Hobby) | `Vatikasaxena/Vati-sCrochetCorner` (with hyphen) | \$0 / month |
| **Backend (API)** | Render (Free Web Service) | `Vatikasaxena/VatisCrochetCorner` (no hyphen) | \$0 / month *(sleeps after 15 min idle)* |
| **Database** | TiDB Cloud Starter (MySQL-compatible, AWS Singapore) | 5 GiB storage + 50M RUs/mo, no credit card | \$0 / month *(no idle RAM billing)* |
| **Image Storage** | Cloudinary (Free Plan) | 25 credits/mo (~25 GB), folder `vatis-crochet-corner/products` | \$0 / month |
| **Analytics** | Google Analytics 4 + Microsoft Clarity | Loaded via Vercel env vars | \$0 / month |
| **Search Engines** | Google Search Console + Bing Webmaster Tools + IndexNow | Domain & URL verified | \$0 / month |

> **Why we moved from Railway MySQL → TiDB Cloud Starter:** Railway's free trial expires after 30 days / \$5 credit because MySQL bills ~370 MB RAM continuously even with 0 orders. TiDB Cloud Starter uses a serverless request-unit quota with \$0/mo spending cap and no credit card required — ideal from 0 to 500+ orders.

---

## 2. Brand & Domain Strategy (Future-Proof)

### Why we chose `vatiscraftlab.in`
- Short, memorable, no hyphens or numbers, easy to say aloud on Instagram Reels.
- **Generic enough to scale:** Does **not** lock the brand into "crochet only" — works equally well for **crochet, Laddu Gopal dresses/poshaks, 3D-printed gifts, resin art, candles, hampers, and future handmade categories**.

### Domain Buying Rules (for any future website)
1. Prefer **`.in`** (for India) or **`.com`** (global). Avoid hyphens and numbers.
2. **Skip all paid registrar upsells:**
   - Skip *Full Domain Protection* (turn on free 2FA instead).
   - Skip *Professional Email* (use free **Cloudflare Email Routing** forwarding later if needed).
   - Skip website builder / hosting bundles (Vercel hosts static/SPA frontends for free with HTTPS).
3. Watch for multi-year cart defaults (select 1 year initially).
4. **Complete `.in` KYC + Email Verification immediately** — registrars lock DNS editing (`Status: On Hold`) until verification finishes.

### Connecting a Domain to Vercel + Backend
1. In **Vercel → Project → Settings → Domains**, add `yourdomain.in` (Vercel adds `www.yourdomain.in` as Production and sets `yourdomain.in` → `308` redirect to `www.yourdomain.in`).
2. Copy the **exact** project-specific DNS values shown by Vercel (do **not** assume generic IPs):
   - **`A`** record: Name `@` → Value shown by Vercel (e.g. `216.198.79.1` for this project)
   - **`CNAME`** record: Name `www` → Value shown by Vercel
3. Update those 2 rows in GoDaddy DNS (leave `NS`, `SOA`, `_dmarc`, `_domainconnect` untouched).
4. Wait 5–15 minutes for Vercel to issue the free SSL certificate (`Valid Configuration`).
5. **Update environment variables:**
   - **Vercel:** `VITE_SITE_URL` = `https://www.yourdomain.in` *(Redeploy once after saving)*
   - **Render:** `CLIENT_URL` = `https://www.yourdomain.in` *(ensures sitemap, emails, and tracking links use the custom domain)*
6. **Allow both apex and `www` origins in backend CORS** (`src/app.js`).

---

## 3. Technical SEO Setup

### A. Static & Dynamic Meta Tags (`index.html` + `src/components/SEO.jsx`)
- `<meta name="viewport">`, `<meta name="theme-color" content="#76529C">`, `<meta name="robots" content="index, follow">`
- Custom **SVG favicon** (`public/favicon.svg`) matching brand identity
- Dynamic **`<link rel="canonical">`** aligned to `https://www.vatiscraftlab.in` (avoids duplicate `www` vs non-`www` indexing)
- **`<noscript>` fallback summary** in `index.html` so non-JavaScript crawlers immediately understand the business, product types, shipping region, and guest checkout
- **`noIndex` prop** on `SEO.jsx` emitting `noindex, nofollow` on private/utility pages:
  - `/admin`, `/admin/login`, `/cart`, `/checkout`, `/order-confirmation/*`, `/delivery/*`

### B. Working Dynamic `sitemap.xml` on a Vercel SPA
**Common trap we fixed:** A Vite SPA rewrite (`/(.*) -> /index.html`) causes `/sitemap.xml` to return HTML instead of XML.

**Fix in `vercel.json` (put proxy rule BEFORE `/(.*)`):**
```json
{
  "framework": "vite",
  "buildCommand": "npm run build",
  "outputDirectory": "dist",
  "rewrites": [
    {
      "source": "/sitemap.xml",
      "destination": "https://vatiscrochetcorner.onrender.com/sitemap.xml"
    },
    {
      "source": "/(.*)",
      "destination": "/index.html"
    }
  ]
}
```
**Backend sitemap improvements (`src/routes/public.routes.js`):**
- Removed `/cart` (private page) and added policy pages (`/policy/return-policy`, `/policy/privacy-policy`).
- Automatically includes all **active categories** and **published, available products**.
- URL-encodes slugs and XML-escapes every `<loc>` and `<lastmod>`.

### C. `public/robots.txt`
- Uses the **full absolute sitemap URL** (`Sitemap: https://www.vatiscraftlab.in/sitemap.xml`).
- Disallows `/admin`, `/cart`, `/checkout`, `/delivery/`, `/order-confirmation/`.
- Explicitly allows search and AI crawlers (see Section 5).

### D. Auto + Custom Product SEO & SMO Directly from Admin
- Added nullable **`products.meta_keywords`** column (`VARCHAR(500)`), auto-migrated safely on server startup via `ensureVariantSchemaColumns()`.
- Added **`buildProductSeoMetadata()`** (`src/middleware/validate.js`):
  - If the admin leaves SEO fields blank, automatically generates:
    - `meta_title`: `<Product Name> | Vati's Craft Lab`
    - `meta_description`: short summary / description (trimmed to 300 chars)
    - `meta_keywords`: deduplicated list of product name, category, primary color, variant colors & sizes, material, `"Vati's Craft Lab"`, `"Vati's Crochet Corner"`, and `"handmade in India"`
  - If the admin enters custom keywords/title/description in **Admin → Products → Add/Edit**, those values take priority and merge cleanly with auto keywords.
- **`ProductDetailsPage.jsx`** outputs dynamic `<title>`, `description`, `keywords`, `og:*`, `twitter:*`, canonical URL, and rich **`Product` JSON-LD** (`sku`, `name`, `description`, `category`, `color`, `material`, `keywords`, `url`, `image`, `brand`, `offers.price`, `offers.availability`).

---

## 4. Social Media Optimization (SMO)

- **Branded Open Graph Share Banner (`public/og-image.jpg`):**
  - Landscape pastel lavender flat-lay preview card (`594 KB`) showing brand name, tagline, and categories.
  - Wired into `og:image`, `twitter:image`, and `twitter:card="summary_large_image"` so WhatsApp, Instagram, Facebook, LinkedIn, and X display a polished boutique card instead of a blank preview.
  - Individual product pages override `og:image` with the selected product's Cloudinary image.
- **One-Tap Sharing on Product Pages (`ProductDetailsPage.jsx`):**
  - **Share Product** (native mobile Web Share sheet with clipboard fallback)
  - **Send to Friend** (direct WhatsApp pre-filled share message + link)
  - **Copy Link** (with confirmation feedback)
- **Consistent Social Links:** Instagram, YouTube, Facebook, and WhatsApp Business linked in the site footer and in `Store` JSON-LD `sameAs`.

---

## 5. AI Chatbot / Answer Engine Optimization (GEO / AEO)

To help **ChatGPT, Perplexity, Gemini, Claude, and Copilot** discover, cite, and recommend your store:

1. **`public/llms.txt`** (`https://www.vatiscraftlab.in/llms.txt`):
   - Plain-text, structured guide for AI assistants covering brand identity, India / pan-India shipping, INR currency, guest checkout, all categories (including Laddu Gopal dresses/poshaks & custom 3D-printed gifts), contact info, policy links, and social links.
2. **Explicit AI Crawler Rules in `public/robots.txt`:**
   - Allows `OAI-SearchBot`, `GPTBot`, `ChatGPT-User`, `PerplexityBot`, `ClaudeBot`, and `Google-Extended` on public pages while keeping admin/checkout routes blocked.
3. **Structured JSON-LD Schema (`HomePage.jsx`):**
   - **`Store`** schema (`name`, `alternateName: "Vati's Craft Lab"`, `description`, `priceRange`, `currenciesAccepted: "INR"`, `addressCountry: "IN"`, `sameAs` social profiles)
   - **`WebSite` + `SearchAction`** schema (points to `/shop?search={search_term_string}`)
   - **`FAQPage`** schema (concise buyer Q&As about where to buy handmade crochet keychains/scrunchies/Laddu Gopal dresses in India, custom/bulk orders, and guest checkout)
4. **Honest Reality Check:** Technical files make your site *readable* to AI; **indexing + third-party mentions** make AI *recommend* it. That's why Google Search Console (powers Google + Gemini), Bing Webmaster Tools (powers ChatGPT Search + Copilot), Google Business Profile reviews, and social/directory links matter so much.

---

## 6. Search Engine Registration & Instant Indexing

| Platform | Status | Purpose |
|---|---|---|
| **Google Search Console** (`sc-domain:vatiscraftlab.in`) | Verified, `https://www.vatiscraftlab.in/` **indexed + HTTPS**, `sitemap.xml` **Success (13 pages)** | Google Search, Google Shopping/Rich Results, Gemini |
| **Bing Webmaster Tools** (`www.vatiscraftlab.in`) | Verified (imported from GSC), `sitemap.xml` & URLs submitted | Bing Search, ChatGPT Search, Microsoft Copilot (`AI Performance` tab) |
| **IndexNow** (auto-ping on publish/edit) | Active (`public/8fbc5efcc05f6133a88d4de6514a9246.txt` + `src/services/indexnow.service.js`) | Instantly notifies Bing/ChatGPT/Yandex whenever a published product or category is created/updated in Admin |

> **Reuse note for another website:** Generate a fresh random 32-hex key with `node -e "console.log(require('crypto').randomBytes(16).toString('hex'))"`, place it at `public/<NEW_KEY>.txt`, and set `INDEXNOW_KEY=<NEW_KEY>` on the backend host.

---

## 7. Analytics & Conversion Tracking

Zero-overhead loader (`src/utils/analytics.js`, called from `src/main.jsx`) — loads scripts **only** when env vars exist on Vercel:

| Vercel Env Variable | Type | Purpose |
|---|---|---|
| `VITE_CLARITY_PROJECT_ID` | `Config` | Free **Microsoft Clarity** heatmaps, click tracking, and session recordings (spot where users drop off on checkout!) |
| `VITE_GA4_MEASUREMENT_ID` | `Config` | Free **Google Analytics 4** (`G-...`, India GMT+5:30, INR, *Drive sales* + *Understand web traffic*) |
| `VITE_SITE_URL` | `Config` | Canonical site base URL (`https://www.vatiscraftlab.in`) |

> **Important:** Vite embeds `VITE_*` variables at **build time** — always click **Deployments → ⋮ → Redeploy** on Vercel after adding or changing any `VITE_*` variable.

---

## 8. Keyword Strategy & Product Title Formula

### Realistic Ranking Expectations (New Domain)
| Keyword Type | Examples | Expected Timeline |
|---|---|---|
| **Brand terms** | `vatis craft lab`, `vatiscraftlab.in` | **#1 in ~1–2 weeks** |
| **Long-tail buyer searches** *(highest order conversion!)* | `handmade crochet laddu gopal dress size 2`, `pastel lavender crochet keychain gift india`, `ruffled handmade crochet scrunchie india` | **2–8 weeks** |
| **Broad high-competition** | `crochet`, `keychain`, `scrunchies`, `craft lab` | **Several months** of consistent products, reviews & backlinks |

### Winning Product Title Formula (Use in Admin)
```text
[Handmade / Custom] + [Material/Style + Product Type] + [Use / Occasion / Size]
```
Examples:
- `Handmade Crochet Laddu Gopal Dress (Poshak) — Multicolour Floral Design, Size 0 to 6`
- `Handmade Pastel Lavender Flower Crochet Keychain — Cute Bag Charm & Birthday Gift`
- `Ruffled Handmade Crochet Scrunchie — Soft Cotton Hair Accessory (Set of 2)`
- `Custom 3D Printed Name Keychain — Personalised Return Gift India`

### Admin SEO Keywords Field Examples
- **Laddu Gopal Dress:** `laddu gopal dress, crochet poshak, kanha ji dress, thakur ji poshak, janmashtami gift, handmade India`
- **Keychain:** `crochet keychain, handmade keychain, cute bag charm, birthday return gift, personalised gift`
- **Scrunchie:** `handmade scrunchie, crochet scrunchie, hair accessories India, pastel aesthetic gift`
- **3D-Printed Gift:** `3d printed keychain, custom 3d printed gift India, personalised desk decor, unique birthday gift`

---

## 9. Scaling Roadmap (0 → 100 → 500+ Orders)

### Phase 1: First 0–25 Orders (Free Organic Only)
- [ ] Publish 10–15 real products with clean **Cloudinary** photos, variant prices/photos, and keyword-rich descriptions.
- [ ] Create a dedicated **`Laddu Gopal Dress`** category in Admin (plus **`3D Printed Gifts`** when ready).
- [ ] Set up **Google Business Profile** (`https://business.google.com/`) with photos, link `https://www.vatiscraftlab.in`, and collect the first **5–10 real reviews**.
- [ ] Set up **Pinterest Business** (`https://business.pinterest.com/`), claim `vatiscraftlab.in`, and pin every product photo linking to `/product/<slug>`.
- [ ] Put `https://www.vatiscraftlab.in` in **Instagram bio, YouTube Shorts descriptions, Facebook page, and WhatsApp Business profile**.
- [ ] Post **3–4 Reels / Shorts per week**: packing videos, making-of clips, *"cute handmade gifts under ₹299"*, *"custom order reveal"*.
- [ ] Create launch coupon **`WELCOME10`** (10% off first order) in **Admin → Coupons** and highlight it in the announcement bar.
- [ ] Collect customer photos + reviews → add to **Admin → Testimonials**.

### Phase 2: 25–100 Orders (Conversion & Repeat Buyers)
- [ ] Review **Microsoft Clarity** recordings weekly to remove friction on product/cart/checkout pages.
- [ ] Review **GA4** top traffic sources (Instagram vs Pinterest vs Google) and double down on the winner.
- [ ] Review **Google Search Console → Performance** for queries ranking positions #6–#20 and improve matching product titles/descriptions.
- [ ] Launch **Combo / Gift Hamper packs** (e.g. *Keychain + Scrunchie + Note Card*) to raise average order value (AOV) above your free-shipping threshold.
- [ ] Partner with 5–10 micro-creators (2k–20k followers) via barter gifting in exchange for an unboxing Reel tagging your page + site link.
- [ ] Include a small printed thank-you card inside parcels with **`vatiscraftlab.in`** QR code + next-order coupon.

### Phase 3: 100–500+ Orders (Paid Growth & Infrastructure Upgrade)
- [ ] Enable **Razorpay** online checkout (cards, UPI intent, netbanking) for higher checkout conversion.
- [ ] Enable **SMTP email** / **WhatsApp Cloud API** automatic order updates (already supported in backend `.env`).
- [ ] Run small targeted **Instagram / Meta retargeting** ads only on proven bestselling Reels and warm audiences.
- [ ] After ~500 orders (or consistent profit), take a standard `.sql` backup and upgrade to an always-on host (~4–12 USD/mo: e.g. single VPS or paid Render Starter + managed MySQL) — **zero code rewrite needed**, Cloudinary images stay untouched.

---

## 10. Reusable Setup Checklist for Any Future Website

Copy this checklist for your next brand/store:

- [ ] **Domain:** Buy generic, future-proof `.in`/`.com` (no hyphens/numbers, skip registrar upsells, complete KYC/email verification).
- [ ] **DNS & SSL:** Add domain + `www` in Vercel, copy exact `A` and `CNAME` records to registrar, confirm HTTPS green checkmark.
- [ ] **Hosting Env:** Set `VITE_SITE_URL`, `CLIENT_URL`, and add both apex & `www` to backend CORS allowlist.
- [ ] **Permanent Media:** Configure Cloudinary (or S3/R2) **before** uploading real products — never rely on ephemeral server disks. Delete cloud images when products/photos are deleted.
- [ ] **Privacy:** Keep `.env` gitignored; never expose personal phone/UPI IDs in public APIs, PDFs, or frontend labels (prefer custom UPI alias / merchant gateway).
- [ ] **Technical SEO:**
  - [ ] Custom `favicon.svg` + `theme-color`
  - [ ] Dynamic `SEO` component with canonical URL + `noindex` on admin/cart/checkout/private pages
  - [ ] Proxy `/sitemap.xml` before SPA fallback in `vercel.json`
  - [ ] Dynamic XML-escaped backend sitemap (published items + categories + policies only)
  - [ ] `robots.txt` with full `Sitemap:` URL, private route disallows, and AI crawler allows
  - [ ] `<noscript>` brand summary in `index.html`
  - [ ] Auto + editable `meta_title`, `meta_description`, `meta_keywords` on products/posts
- [ ] **SMO:**
  - [ ] Branded 16:9 / 1200×630 `og-image.jpg` + `og:*` + `twitter:card="summary_large_image"`
  - [ ] Share buttons (native Web Share, WhatsApp share, Copy Link)
- [ ] **AI / GEO:**
  - [ ] `public/llms.txt` summarizing business, categories, policies, URLs, and contact info
  - [ ] JSON-LD: `Store`/`Organization`, `WebSite` + `SearchAction`, `FAQPage`, `Product`
- [ ] **Indexing & Tracking:**
  - [ ] Verify Domain Property in Google Search Console, submit `sitemap.xml`, request indexing on `/` & `/shop`
  - [ ] Import into Bing Webmaster Tools, submit `sitemap.xml` + key URLs
  - [ ] Add `IndexNow` key file in `public/<key>.txt` + backend auto-ping on publish/update
  - [ ] Add Microsoft Clarity (`VITE_CLARITY_PROJECT_ID`) + GA4 (`VITE_GA4_MEASUREMENT_ID`), redeploy
- [ ] **Off-Site Launch:**
  - [ ] Google Business Profile + first 5 reviews
  - [ ] Pinterest Business (claim domain + pin every product)
  - [ ] Social bios/descriptions + consistent Reels/Shorts + launch coupon

---

## 11. Completed Implementation Log (Git Commits)

### Backend (`Vatikasaxena/VatisCrochetCorner` → Render)
- `f9948ae` — Added project docs, gitignored stray env/IDE files, fixed stale `.env` message
- `41a57c2` — Hidden UPI ID from public `/api/config`, payment notes, and PDF invoices
- `79080ac` — Added variant photos (`variant_id`/`image_url`), variant price overrides, non-destructive upsert, and fixed multi-page PDF invoice overlap
- `35100d4` — Cleared/updated `product_variants.image_url` on image delete or reassignment
- `68109fa` — Deleted product images from Cloudinary (with CDN invalidation) on product delete
- `c8e6e1c` — Cleaned `sitemap.xml` (removed `/cart`, added policies, URL encoding & XML escaping)
- `9f92da8` — Allowed `vatiscraftlab.in` and `www.vatiscraftlab.in` in CORS origins
- `9e1e996` — Added automatic `IndexNow` pings on product/category create & update
- `45cb566` — Added `products.meta_keywords` column + automatic/custom SEO/SMO metadata generation

### Frontend (`Vatikasaxena/Vati-sCrochetCorner` → Vercel)
- `0f8dd8e` — Added Admin variant price/photo UI, checkout `variant_id`, and hid UPI ID on customer pages
- `4bda086` — Showed default variant price & image on `ProductCard`
- `4d8142d` — Filtered product gallery by selected variant & hid price inside variant chips
- `cf57729` — Prevented stale `variant.image_url` display after image deletion
- `0a53aea` — Added OG banner (`og-image.jpg`), `favicon.svg`, Twitter cards, canonical URLs, `vercel.json` sitemap proxy, initial schema, and `noindex` on private pages
- `73f8e60` — Switched canonical, sitemap, OG URLs, and schema to `vatiscraftlab.in`
- `4d25f2b` — Added `public/llms.txt`, explicit AI crawler rules, `<noscript>` summary, `Store` & `FAQPage` JSON-LD
- `b730e7a` — Added `IndexNow` verification key, product Share/Copy Link buttons, optional GA4/Clarity loader, and 3D-print craft keywords
- `55e7105` — Targeted `Vati's Craft Lab`, `Laddu Gopal dress / poshak`, crochet, keychain, and scrunchies SEO keywords
- `c353192` — Added Admin SEO/SMO keyword fields + emitted product keywords & enriched `Product` JSON-LD

---

## 12. Ongoing Maintenance Reminders
- **Security:** Never commit `.env` or share database passwords/API secrets in chat; keep unused old database projects deleted/rotated.
- **Backups:** Once real orders begin, export a periodic `.sql` backup from TiDB Cloud (free tier has no automatic SLA backups).
- **Render `CLIENT_URL`:** Keep set to `https://www.vatiscraftlab.in` (no trailing slash).
- **Content Refresh:** Check Google Search Console, Bing `AI Performance`, GA4, and Clarity once every 2 weeks.
