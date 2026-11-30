# ATELIER CLIENT MANIFEST — NEWPORT NAILS AND SPA

- **Slug:** `newportnailsandspa`
- **Live Demo URL:** https://newportnailsandspa.wynnpages.com.au
- **Official Domain:** Pending
- **Stripe Customer ID:** `cus_Vik439J89O69Pq`
- **Selected Haute Couture Palette:** `01` (`01` Terracotta & Gold | `02` Rose Silk & Rose-Gold | `03` Botanical Sage | `04` Espresso Cashmere & Brushed Gold | `05` Coastal Pearl & Mineral Slate)
- **Business Name:** Newport Nails and Spa
- **Display Phone:** 0466 911 155
- **SMS Phone:** 0466 911 155
- **Email:** email.italia1612@gmail.com
- **Address / Suburb:** 2 Lakeview Promenade, Newport QLD 4020, Australia
- **Social & Booking Links:**
  - **Booking (Fresha):** https://www.fresha.com/lvp/newport-nails-and-spa-lakeview-promenade-newport-eX56v2
  - **Instagram:** https://www.instagram.com/newport_nailsandspa/ (`@newport_nailsandspa`)
  - **Facebook:** https://www.facebook.com/p/Newport-nails-and-spa-100089134966869/
- **Client Preferred Colors / Vibe Notes:** Curated Atelier | N/A

## Google Maps "About" Highlights & Amenities (Integrated in `#visit` & Schema.org `NailSalon`)
- **Accessibility:** Wheelchair-accessible car park, Wheelchair-accessible entrance
- **Service Options:** On-site services
- **Planning:** Appointment required (via live Fresha portal), Accepts walk-ins
- **Payments:** Credit cards, Debit cards, NFC mobile payments
- **Children:** Good for kids

## Client Uploaded Brief Assets (`_client_uploads/`)
- Storefront Wall Signage Reference provided: `"Newport / NAILS & SPA"` calligraphic script with spiral curl on the `"N"` and continuous lower script flow. Using curated Australian AUD sample menu in `window.SALON_MENU_DATA`.

## Bespoke Brand Identity & Gold-Leaf Assets
- **Gold-Leaf Calligraphic Logo (`assets/newport-logo.svg`, `assets/logo.svg`):** Custom 24K gold-leaf 3D vector redraw of the calligraphic `"Newport"` script from the salon's wall signage, harmonized inside `#brand-logo-slot` in Header & Reserve Card seal in `#visit`.
- **Gold-Leaf `"N"` Favicon (`favicon.svg`, `favicon.png`):** Embossed Palette `01` wax seal bearing the custom 24K gold-leaf calligraphic `"N"` with signature spiral top curl matching the salon's wall script.
- **Bespoke 70% 24K Gold Hero Oil Painting & Living Layers (`assets/client-photo-hero-clean.jpg`, `assets/client-photo-hero-curtain-l.webp`, `assets/client-photo-hero-curtain-r.webp`, `assets/client-photo-hero-client-edge.webp`, `assets/client-photo-hero-flowers.webp`, `assets/client-photo-hero.jpg`):**
  - Custom Palette `01` `896×1200` portrait featuring `"Newport / NAILS & SPA"` scaled inside the recessed plaster arch in radiant warm 24K brushed champagne gold with airy limestone-taupe wall shadows matching the luminous studio aesthetic.
  - **Living Oil Painting Mode (`window.ATELIER_CONFIG.livingHero.enabled: true`):** Renders the clean window/plaster/vase base plate (`client-photo-hero-clean.jpg`) underneath two GPU-composited gently billowing sheer linen curtains (`client-photo-hero-curtain-l.webp`, `22 KB`; `client-photo-hero-curtain-r.webp`, `19 KB`) pinned to their top brass rod, with the seated client foreground edge (`client-photo-hero-client-edge.webp`, `9 KB`) locked cleanly in front of the right curtain and the eucalyptus & wattle bouquet (`client-photo-hero-flowers.webp`, `23 KB`) swaying gently around the vase rim (`85.22% 91.88%`). Zero artificial light overlays, zero overlay buttons, opting into motion strictly under `@media (prefers-reduced-motion: no-preference)`.
  - **Instant Rollback Paths:**
    1. Live A/B Static View: append `?static-hero=1` to URL (`https://newportnailsandspa.wynnpages.com.au/?static-hero=1`).
    2. Disable Living Motion cleanly: set `window.ATELIER_CONFIG.livingHero.enabled = false` in `index.html` (reverts instantly to the matching static painting `assets/client-photo-hero.jpg`).

## Antigravity Editing Rules
1. Always preserve the **WynnPages Digital Atelier** standards in `clients/GEMINI.md` (oil-painting + gold-leaf aesthetic, zero emojis, italic accent heading signature).
2. Update salon details, palette, and real menu pricing inside `<script id="atelier-salon-data">` (`window.ATELIER_CONFIG` & `window.SALON_MENU_DATA`) in `index.html`.
3. Run `node scripts/atelier-sync.mjs push newportnailsandspa` after editing to publish immediately to `https://newportnailsandspa.wynnpages.com.au`.
