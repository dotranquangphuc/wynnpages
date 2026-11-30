# ATELIER MANIFEST — The Trend Nails

- **Slug:** `thetrendnailsandbeauty`
- **Live URL:** `https://thetrendnailsandbeauty.wynnpages.com.au`
- **Template Base:** `nails-atelier` (Pearl Nails Spa / Lux Nail Bar & Co. Haute Couture Standard + Verified Sanctuary Amenities)
- **Deal Status:** `lead`

## 1. Brand & Contact Configuration (`window.ATELIER_CONFIG`)
- **Business Name:** `The Trend Nails`
- **Subtitle:** `Nail, Russian Manicure & Head Spa Sanctuary`
- **Monogram:** `T`
- **24K Gold-Leaf Logo:** `/assets/trend-logo.svg?v=20261130tn1` (Fallback: `/assets/logo.svg?v=20261130tn1`)
- **Favicon:** `/favicon.svg` & `/favicon.png` (24K Gold-Leaf `"T"` Wax Seal)
- **Palette:** `01` — *Sunlit Limestone, Champagne Gold & Terracotta*
- **Suburb & State:** `Highland Park, QLD` (Gold Coast)
- **Address:** `10 Trafalgar Street, Highland Park QLD 4211, Australia`
- **Phone / SMS:** `0451 989 448` (`tel:+61451989448`)
- **Booking Link (Fresha):** `https://www.fresha.com/vi/a/the-trend-nails-highland-park-10-trafalgar-street-gzqd2p36`
- **Instagram:** `@the_trend_nails` (`https://www.instagram.com/the_trend_nails/?hl=en`)
- **Facebook:** `https://www.facebook.com/theartofbeauties/`
- **Fresha Rating:** `5.0` ★ (`63+` Glowing Reviews • `19+ Years Experience`)
- **Verified Sanctuary Values:** Wheelchair accessible • Parking available • Organic products only • Vegan products only • Environmentally friendly • Woman-owned • Kid-friendly & Pet-friendly

## 2. Opening Hours (from Fresha)
- **Monday:** `9:00 AM – 5:30 PM`
- **Tuesday:** `Closed`
- **Wednesday:** `9:00 AM – 5:30 PM`
- **Thursday:** `9:00 AM – 5:30 PM`
- **Friday:** `9:00 AM – 5:30 PM`
- **Saturday:** `9:00 AM – 1:00 PM`
- **Sunday:** `Closed`

## 3. Living Oil-Painting Hero & Custom Assets (`clients/thetrendnailsandbeauty/assets/`)
- **Living Hero Base (Clean Plate):** `/assets/client-photo-hero-clean.jpg?v=20261130tn1` (Sunlit Australian atelier arch with 3D brushed 24K gold `"The Trend / NAILS & HEAD SPA"` wall signage positioned high in the arch above the technician)
- **Static Hero Fallback:** `/assets/client-photo-hero.jpg?v=20261130tn1`
- **Animated WebP Layers:**
  - `/assets/client-photo-hero-curtain-l.webp`
  - `/assets/client-photo-hero-curtain-r.webp`
  - `/assets/client-photo-hero-client-edge.webp`
  - `/assets/client-photo-hero-flowers.webp`
- **Instant Rollback to Static Hero:** Append `?static-hero=1` to the URL or set `"livingHero": { "enabled": false }` in `window.ATELIER_CONFIG`.

## 4. Real Service Categories & AUD Pricing (`window.SALON_MENU_DATA` — 68 Services from Fresha)
1. **BIAB, Hard Gel & Gel-X (`id: "biab"`):**
   - `GelBottle BIAB Infill (Short Nails)` — `$70` (`40 mins`, *Most Loved*)
   - `GelBottle BIAB Infill (Long / Extra Long)` — `$75` (`40–45 mins` — `$75` Long • `$80` Extra Long)
   - `GelBottle Soft BIAB Full Set (With Tips)` — `$90` (`45 mins`, *Signature*)
   - `Hard Gel / Hard BIAB Infill (Short / Long)` — `$85` (`40–45 mins` — `$85` Short • `$90` Long)
   - `Hard Gel / Hard BIAB Full Set (Short / Long)` — `$100` (`40–45 mins`, *Extra Strength* — `$100` Short • `$110` Long with tips)
   - `Gel-X Extensions (Short, Long or Toes)` — `$85` (`40–45 mins` — Short `$85` • Long `$85` • Toes with Gel Polish `$85`)
   - `Full Set Dual Form Gel Extensions` — `$120` (`60 mins`, *Dual Form*)
2. **Russian Manicure & Spa Pedicure (`id: "pedicure"`):**
   - `Russian Manicure with Gel Polish` — `$80` (`40 mins`, *Signature Craft*)
   - `Russian Manicure (With Other Services / Bare)` — `$50` (`30 mins` • Extra manicure with gel service `+$15`)
   - `Shellac Pedicure` — `$60` (`40 mins`, *Best Seller*)
   - `Deluxe Spa Pedicure (Steamer & Oil Candle)` — `$120` (`60 mins`, *Luxury Ritual*)
   - `BIAB Spa Pedicure` — `$120` (`60 mins`)
   - `Shellac Manicure` — `$50` (`30 mins` • Standalone Gel Polish `$45`)
   - `Classic Manicure or Classic Pedicure` — `$35` (`20 mins` — `$35` Manicure • `$50` Pedicure)
3. **Japanese Head Spa (`id: "headspa"`):**
   - `Express Japanese Head Spa` — `$99` (`40 mins`, *40-Min Reset*)
   - `Classic Signature Japanese Head Spa` — `$149` (`70 mins`, *Most Popular* — includes mini facial & waterfall therapy)
   - `Diamond Signature Japanese Head Spa` — `$249` (`90 mins`, *90-Min Couture* — includes holistic collagen facial, waterfall & steam therapy)
   - `Post-Head Spa Hair Styling` — `$50` (`20 mins` — Straightening or curling)
4. **Acrylics & Bespoke Nail Art (`id: "acrylics"`):**
   - `Acrylic Infill (Short, Long or Extra Long)` — `$60` (`35–40 mins`, *Popular* — `$60` Short • `$65` Long • `$70` Extra Long)
   - `Full Set Acrylics (Short or Long Nails)` — `$75` (`40–45 mins` — `$75` Short • `$80` Long)
   - `French Tip, Ombré or Mirror Chrome Add-On` — `$20` (`+10–15 mins`, *Artisan*)
   - `Bespoke Nail Art (Simple to Couture)` — `$25` (`10–60 mins` — Simple `$25–$30` • Extra `$60` • Complicated `$120`)
   - `Safe Removal, Nail Fix & Tidy` — `$10` (`10–20 mins` — 1 Nail Fix `$10` • Cut & File `$20` • Gel Polish Removal `$20` • Acrylic Removal `$30` • Hard Gel Removal `$40`)
5. **Korean Lash Lift, Brows & Waxing (`id: "lashes"`):**
   - `Korean Lash Lift & Tint` — `$120` (`60 mins`, *Lasts up to 8 Wks* — Korean Lash Lift standalone `$90`)
   - `Brow Sculpt with Hybrid Dye` — `$65` (`30 mins`, *7-Week Hair Stain* — Hybrid Brow Dye standalone `$30`)
   - `Brow Sculpt with Standard Tint` — `$50` (`30 mins` — Brow Wax & Tint `$40` • Brow Lamination `$40`)
   - `Express Brow Wax, Brow Tint or Lash Tint` — `$20` (`10–20 mins` — Brow Wax `$20` • Brow Tint `$20` • Lash Tint `$30`)
   - `Facial Waxing (Lip, Chin or Full Face)` — `$15` (`10–20 mins` — Lip/Chin `$15` • Full Face `$45`)
   - `Body & Brazilian Waxing` — `$20` (`15–30 mins` — Underarms `$20` • Half Arm `$25` • Full Arm `$45` • Half Leg `$40` • Full Leg `$60` • Bikini `$30` • Brazilian `$50`)

## 5. Quick CLI Commands
```bash
# Push local changes to https://thetrendnailsandbeauty.wynnpages.com.au
node scripts/atelier-sync.mjs push thetrendnailsandbeauty

# Push all templates, client demos, and commit to GitHub main
node scripts/atelier-sync.mjs push-all
```
