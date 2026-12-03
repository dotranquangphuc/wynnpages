# ATELIER MANIFEST — Your Nail Studio

- **Slug:** `yournailstudio`
- **Live URL:** `https://yournailstudio.wynnpages.com.au`
- **Stripe Customer ID:** `cus_VjotDRV7hYzIxV`
- **Template Base:** `nails-atelier` (Pearl Nails Spa / Lux Nail Bar & Co. Haute Couture Standard + Sydney CBD Sanctuary Amenities)
- **Deal Status:** `lead`

## 1. Brand & Contact Configuration (`window.ATELIER_CONFIG`)
- **Business Name:** `Your Nail Studio`
- **Subtitle:** `Japanese & Korean Nail Sanctuary — Sydney CBD`
- **Monogram:** `Y`
- **24K Gold-Leaf Logo:** `/assets/yournail-logo.svg?v=20261203yn1` (Fallback: `/assets/logo.svg?v=20261203yn1`)
- **Favicon:** `/favicon.svg` & `/favicon.png` (24K Gold-Leaf `"Y"` Wax Seal)
- **Palette:** `01` — *Sunlit Limestone, Champagne Gold & Terracotta*
- **Suburb & State:** `Sydney CBD, NSW`
- **Address:** `Unit 15, Level 1, 368 Sussex Street, Sydney NSW 2000, Australia`
- **Phone / SMS:** `0431 403 313` (`tel:+61431403313`)
- **Booking Flow:** Direct Phone/SMS (`0431 403 313`) & Instagram DM quotes (`bookingUrl: ""`)
- **Instagram:** `@yournailstudio_sydney` (`https://www.instagram.com/yournailstudio_sydney/`)
- **Facebook:** `https://www.facebook.com/yournailstudio.sydney/`
- **Google Rating:** `5.0` ★ (`157+` Sydney Local Reviews)

## 2. Opening Hours (Verified Google Maps)
- **Monday – Sunday (Open 7 Days):** `10:00 AM – 8:00 PM`

## 3. Living Oil-Painting Hero & Custom Assets (`clients/yournailstudio/assets/`)
- **Living Hero Base (Clean Plate):** `/assets/client-photo-hero-clean.jpg?v=20261203yn1` (Sunlit Australian atelier arch with 3D brushed 24K gold `"Your Nail / STUDIO • SYDNEY"` wall signage positioned high in the arch above the technician)
- **Static Hero Fallback:** `/assets/client-photo-hero.jpg?v=20261203yn1`
- **Animated WebP Layers:**
  - `/assets/client-photo-hero-curtain-l.webp`
  - `/assets/client-photo-hero-curtain-r.webp`
  - `/assets/client-photo-hero-client-edge.webp`
  - `/assets/client-photo-hero-flowers.webp`
- **Instant Rollback to Static Hero:** Append `?static-hero=1` to the URL or set `"livingHero": { "enabled": false }` in `window.ATELIER_CONFIG`.

## 4. Curated Sydney CBD Service Categories & AUD Pricing (`window.SALON_MENU_DATA`)
1. **BIAB & Japanese/Korean Gel (`id: "biab"`):**
   - `Signature Structured BIAB Overlay` — `$80` (`60 mins`, *Most Loved*)
   - `BIAB Infill & Rebalance` — `$75` (`60 mins`)
   - `Japanese & Korean Soft Gel Manicure` — `$65` (`50 mins`, *Signature*)
   - `Restorative Natural Nail Manicure` — `$50` (`40 mins`)
2. **Soft Gel Extensions (Gel-X) (`id: "extensions"`):**
   - `Soft Gel Extensions (Full Set)` — `$95` (`75 mins`, *Instant Length*)
   - `Sculpted Hard Gel Extensions` — `$115` (`90 mins`)
   - `Gentle Soak-Off Removal & Tidy` — `$30` (`30 mins` • `$15` with new set)
3. **Bespoke Nail Art & Trends (`id: "artistry"`):**
   - `Micro-French, Cat-Eye or Pearl Chrome` — `$20` (`+15 mins`, *Trend Favourite*)
   - `Custom Tier II Korean & Japanese Nail Art` — `$35+` (`+25 mins`, *Artisan*)
   - `Reference-Photo Couture Full Set Art` — `$55+` (`+40 mins`)
4. **Botanical Spa Pedicure (`id: "pedicure"`):**
   - `Botanical Spa Gel Pedicure` — `$85` (`55 mins`, *Best Seller*)
   - `Express Gel Polish Pedicure` — `$65` (`40 mins`)
   - `BIAB Structured Gel Pedicure` — `$100` (`65 mins`)

## 5. Quick CLI Commands
```bash
# Push local changes to https://yournailstudio.wynnpages.com.au
node scripts/atelier-sync.mjs push yournailstudio

# Push all templates, client demos, and commit to GitHub main
node scripts/atelier-sync.mjs push-all
```
