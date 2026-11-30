# ATELIER MANIFEST — Perth Nails

- **Slug:** `perthnails`
- **Live URL:** `https://perthnails.wynnpages.com.au`
- **Original Client Website (Transcribed):** `https://perthnails.com.au/`
- **Template Base:** `nails-atelier` (Pearl Nails Spa / Lux Nail Bar & Co. Haute Couture Standard + Google Maps "About" Amenities)
- **Stripe Customer ID:** `cus_VilPnMXicGGnNY`
- **Deal Status:** `lead`

## 1. Brand & Contact Configuration (`window.ATELIER_CONFIG`)
- **Business Name:** `Perth Nails`
- **Subtitle:** `Nail, Lash & Beauty Sanctuary`
- **Monogram:** `P`
- **24K Gold-Leaf Logo:** `/assets/perth-logo.svg?v=20261130pn1` (Fallback: `/assets/logo.svg?v=20261130pn1`)
- **Favicon:** `/favicon.svg` & `/favicon.png` (24K Gold-Leaf `"P"` Wax Seal)
- **Palette:** `01` — *Sunlit Limestone, Champagne Gold & Terracotta*
- **Suburb & State:** `Northbridge, WA`
- **Address:** `Shop 2, 134 Aberdeen Street, Northbridge WA 6003, Australia` ("Two minutes from Perth CBD")
- **Phone / SMS:** `0435 458 363` (`tel:+61435458363`)
- **Email:** `parisspabeauty@gmail.com`
- **Booking Link:** Direct Call / `#visit` Reservation Flow (`bookingUrl: ""` — since `perthnails.com.au/booking/` is a static page without an active booking form)
- **Instagram:** `@perth_nails_6003` (`https://instagram.com/perth_nails_6003`)
- **Facebook:** `https://www.facebook.com/parisbeautyhealthspacentre`
- **Google Rating:** `4.5` ★ (`186+` Google Reviews • Senior technicians with `10+ years` experience)

## 2. Opening Hours (from `https://perthnails.com.au/`)
- **Monday – Saturday:** `10:00 AM – 6:00 PM`
- **Sunday:** `Closed`

## 3. Living Oil-Painting Hero & Custom Assets (`clients/perthnails/assets/`)
- **Living Hero Base (Clean Plate):** `/assets/client-photo-hero-clean.jpg?v=20261130pn1` (Sunlit Australian atelier arch with 3D brushed 24K gold `"Perth / NAILS & BEAUTY"` wall signage)
- **Static Hero Fallback:** `/assets/client-photo-hero.jpg?v=20261130pn1`
- **Animated WebP Layers:**
  - `/assets/client-photo-hero-curtain-l.webp`
  - `/assets/client-photo-hero-curtain-r.webp`
  - `/assets/client-photo-hero-client-edge.webp`
  - `/assets/client-photo-hero-flowers.webp`
- **Instant Rollback to Static Hero:** Append `?static-hero=1` to the URL or set `"livingHero": { "enabled": false }` in `window.ATELIER_CONFIG`.

## 4. Real Service Categories & AUD Pricing (`window.SALON_MENU_DATA` from `perthnails.com.au`)
1. **BIAB, Gel-X & Acrylics (`id: "biab"`):**
   - `Gel-X / Gel Builder / BIAB Overlay` — `$70` (`60 mins`, *Most Loved*)
   - `Full Set Acrylic + Shellac` — `$75` (`65 mins`, *Signature*)
   - `Refill / Infill + Shellac` — `$70` (`55 mins`)
   - `Full Set French Tip` — `$90` (`70 mins`)
   - `Full Set Ombré` — `$100` (`75 mins`)
   - `Bespoke Nail Art Design & Add-Ons` — `From $5` (`+15 mins`, *Artisan* — Nail Art from `$5/nail`, Nail Repair from `$5/nail`, French Tip add-on `$15`, SNS / Dipping Powder available)
   - `Gentle Take-Off & Clean` — `$25` (`25 mins`, `$10–$15` with new service)
2. **Manicure & Spa Pedicure (`id: "pedicure"`):**
   - `Spa Pedicure + Shellac` — `$55` (`50 mins`, *Best Seller*)
   - `Royal Pedicure + Shellac` — `$90` (`70 mins`, *Royal Ritual*)
   - `Classic Spa Pedicure` — `$50` (`45 mins`)
   - `Manicure + Shellac` — `$50` (`45 mins`)
   - `Classic Manicure` — `$35` (`35 mins`)
   - `Express Cut, Buff, Shape & Shellac` — `$40` (`25 mins`, `$40` Hands / `$45` Toes • Classic Polish `$25` Hands / `$30` Toes)
3. **Eyelash Extensions & Lift (`id: "lashes"`):**
   - `3D Natural Eyelash Extensions (Full Set)` — `$130` (`75 mins`, *Natural Look* — Refills: 7–14d `$95`, 14–21d `$110`, 21–28d `$120`)
   - `4D Classic Eyelash Extensions (Full Set)` — `$150` (`85 mins` — Refills: 7–14d `$100`, 14–21d `$130`, 21–28d `$145`)
   - `6D Hybrid Eyelash Extensions (Full Set)` — `$170` (`95 mins`, *Most Popular* — Refills: 7–14d `$125`, 14–21d `$140`, 21–28d `$155`)
   - `14D Mega Volume Eyelash Extensions` — `$198` (`110 mins`, *Couture Volume* — Refills: 7–14d `$150`, 14–21d `$165`, 21–28d `$190`)
   - `Keratin Eyelash Perm / Lift` — `$80` (`50 mins`)
   - `Eyelash Extension Removal & Spa Cleanse` — `$45` (`25 mins`, `$20` with new set)
4. **Waxing & Brow Bar (`id: "waxing"`):**
   - `Eyelash & Brow Tint + Wax Combo` — `$65` (`35 mins`, *Complete Frame*)
   - `Eyebrow Wax + Brow Tint` — `$40` (`25 mins` — Brow Wax `$25`, Brow Tint `$15`, Eyelash Tint `$15`)
   - `Facial & Underarm Waxing` — `$15` (`15 mins` — Lip `$15`, Chin `$20`, Lip & Chin `$35`, Nostril `$15`, Underarms `$15`, Full Face `$75`)
   - `Body Waxing (Arms, Legs & Back)` — `$40` (`30 mins` — Half Arm `$40`, Full Arm `$65`, Half Leg `$55`, Full Leg `$75`, Full Back `$85`)
   - `Bikini & Full Brazilian Waxing` — `$50` (`30 mins` — Bikini `$50`, Brazilian `$80`)
5. **Facials, Brow Tattoo & Makeup (`id: "beauty"`):**
   - `Bespoke Spa Facial Treatments` — `$75` (`60 mins`, *Skin Glow* — `$75 – $150`)
   - `Cosmetic Eyebrow Tattoo (Incl. 2 Touch-Ups)` — `$450` (`120 mins`, *2 Touch-Ups Incl.*)
   - `Natural, Fashion & Full Occasion Makeup` — `$40` (`45 mins` — Natural `$40`, Fashion from `$50`, Full Make Up `$70`)

## 5. Quick CLI Commands
```bash
# Push local changes to https://perthnails.wynnpages.com.au
node scripts/atelier-sync.mjs push perthnails

# Push all templates, client demos, and commit to GitHub main
node scripts/atelier-sync.mjs push-all
```
