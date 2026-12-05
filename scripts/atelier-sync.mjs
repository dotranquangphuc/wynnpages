#!/usr/bin/env node
/**
 * WynnPages Digital Atelier — Local <-> Live KV Sync & Initializer CLI
 *
 * Commands:
 *   node scripts/atelier-sync.mjs init <slug> [--palette 01|02|03|04|05] [--template nails-atelier|tradie-emergency|tradie-luxury|tradie-b2b] [--name "Business Name"]
 *   node scripts/atelier-sync.mjs pull <slug>
 *   node scripts/atelier-sync.mjs pull-all
 *   node scripts/atelier-sync.mjs push <slug>
 *   node scripts/atelier-sync.mjs sync-template
 */

import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const CLIENTS_DIR = path.join(ROOT_DIR, 'clients');
const TEMPLATE_HTML_PATH = path.join(CLIENTS_DIR, '_templates', 'nails-atelier', 'index.html');
const PUBLIC_TEMPLATE_COPY = path.join(ROOT_DIR, 'templates', 'nails-atelier.html');
const TRADIE_TEMPLATES = {
  'tradie-emergency': path.join(ROOT_DIR, 'templates', 'tradie-master', '1-emergency-plumber.html'),
  'tradie-luxury': path.join(ROOT_DIR, 'templates', 'tradie-master', '2-luxury-builder.html'),
  'tradie-b2b': path.join(ROOT_DIR, 'templates', 'tradie-master', '3-b2b-contractor.html'),
  'tradie-craft-landscaping': path.join(ROOT_DIR, 'templates', 'tradie-master', '4-craft-landscaping.html')
};

const STUDIO_ORIGIN = process.env.WYNN_ORIGIN || 'https://wynnpages.com.au';
const ADMIN_KEY = process.env.WYNN_ADMIN_KEY || 'wynn2026';

function slugify(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function parseArgs(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--')) {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith('--')) {
        flags[key] = next;
        i++;
      } else {
        flags[key] = 'true';
      }
    } else {
      positional.push(arg);
    }
  }
  return { positional, flags };
}

function parseSocialAndBookingLinks(raw) {
  const result = { instagramUrl: '', instagramHandle: '', facebookUrl: '', bookingUrl: '' };
  if (!raw) return result;
  const tokens = String(raw).split(/[\s,|;]+/).map((s) => s.trim()).filter(Boolean);
  for (const t of tokens) {
    const lower = t.toLowerCase();
    if (lower.includes('instagram.com/') || lower.startsWith('@')) {
      if (lower.startsWith('@')) {
        result.instagramHandle = t;
        result.instagramUrl = `https://instagram.com/${t.slice(1)}`;
      } else {
        result.instagramUrl = t.startsWith('http') ? t : `https://${t}`;
        const m = result.instagramUrl.match(/instagram\.com\/([^/?#]+)/i);
        if (m && m[1]) result.instagramHandle = `@${m[1]}`;
      }
    } else if (lower.includes('facebook.com/') || lower.includes('fb.com/')) {
      result.facebookUrl = t.startsWith('http') ? t : `https://${t}`;
    } else if (
      lower.includes('fresha.com') ||
      lower.includes('timely') ||
      lower.includes('squareup.com') ||
      lower.includes('square.site') ||
      lower.includes('vagaro.com') ||
      lower.includes('booksy.com') ||
      lower.includes('treatwell') ||
      lower.startsWith('http')
    ) {
      if (!result.bookingUrl) {
        result.bookingUrl = t.startsWith('http') ? t : `https://${t}`;
      }
    }
  }
  return result;
}

function inferAuState(pc) {
  const n = Number(pc);
  if (!pc || Number.isNaN(n)) return '';
  if (pc.startsWith('08') || pc.startsWith('09')) return 'NT';
  if ((n >= 2600 && n <= 2618) || (n >= 2900 && n <= 2920)) return 'ACT';
  if (n >= 2000 && n <= 2999) return 'NSW';
  if (n >= 3000 && n <= 3999) return 'VIC';
  if (n >= 4000 && n <= 4999) return 'QLD';
  if (n >= 5000 && n <= 5799) return 'SA';
  if (n >= 6000 && n <= 6797) return 'WA';
  if (n >= 7000 && n <= 7799) return 'TAS';
  return '';
}

function parseAuAddress(raw) {
  const str = String(raw || '').trim();
  if (!str) return { street: '', streetName: '', suburb: '', state: '', postcode: '' };
  const pcMatch = str.match(/\b(\d{4})\b/);
  const postcode = pcMatch ? pcMatch[1] : '';
  const stMatch = str.match(/\b(NSW|VIC|QLD|WA|SA|TAS|ACT|NT)\b/i);
  const state = stMatch ? stMatch[1].toUpperCase() : inferAuState(postcode);

  const cleanedParts = str
    .split(',')
    .map((p) => p
      .replace(/\bAustralia\b/gi, '')
      .replace(/\b(NSW|VIC|QLD|WA|SA|TAS|ACT|NT)\b/gi, '')
      .replace(/\b\d{4}\b/g, '')
      .replace(/\s+/g, ' ')
      .trim()
    )
    .filter(Boolean);

  let street = '';
  let suburb = '';
  if (cleanedParts.length >= 2) {
    street = cleanedParts[0];
    suburb = cleanedParts[1];
  } else if (cleanedParts.length === 1) {
    const single = cleanedParts[0];
    if (/^\d+|^(shop|suite|unit|level)\b/i.test(single)) {
      street = single;
    } else {
      suburb = single;
    }
  }
  const streetName = street
    .replace(/^(?:shop|suite|unit|level|lvl)\s*[a-z0-9/-]+[,\s/]*/i, '')
    .replace(/^\d+[a-z]?[/-]?\d*\s+/i, '')
    .trim();

  return { street, streetName, suburb, state, postcode };
}

function buildClientFaviconSvg(bizName, palette = '01') {
  const initial = (String(bizName || '').replace(/[^A-Za-z]/g, '').charAt(0) || 'A').toUpperCase();
  const themes = {
    '01': { bg1: '#FCF9F3', bg2: '#F3DFB2', ring: '#D49B28', accent: '#96432B' },
    '02': { bg1: '#FFFDFB', bg2: '#F5DFD4', ring: '#C89378', accent: '#9E5850' },
    '03': { bg1: '#FAFCF8', bg2: '#DCE6DF', ring: '#B59461', accent: '#466052' },
    '04': { bg1: '#FCF9F4', bg2: '#E8DBC8', ring: '#C69C47', accent: '#5C4033' },
    '05': { bg1: '#FAFCFD', bg2: '#D8E3EB', ring: '#C4A267', accent: '#3D5A6C' }
  };
  const t = themes[palette] || themes['01'];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">
  <defs>
    <radialGradient id="wax" cx="32%" cy="28%" r="72%">
      <stop offset="0%" stop-color="${t.bg1}"/>
      <stop offset="100%" stop-color="${t.bg2}"/>
    </radialGradient>
  </defs>
  <circle cx="32" cy="32" r="30" fill="url(#wax)" stroke="${t.ring}" stroke-width="2.2"/>
  <circle cx="32" cy="32" r="25.5" fill="none" stroke="${t.ring}" stroke-width="0.9" stroke-opacity="0.55"/>
  <text x="32" y="42.5" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-style="italic" font-weight="700" font-size="31" fill="${t.accent}">${initial}</text>
</svg>\n`;
}

function injectClientIntoMasterHtml(templateHtml, client, paletteOverride) {
  const bizName = (client && (client.businessName || client.name)) || 'Maison Élan';
  const monogram = bizName.replace(/[^A-Za-z]/g, '').charAt(0).toUpperCase() || 'A';
  const validPal = ['01', '02', '03', '04', '05'].includes(paletteOverride) ? paletteOverride : '01';
  const palette = validPal;
  const address = (client && client.businessAddress) || 'Melbourne, VIC';
  const parsedAddr = parseAuAddress(address);
  const displayPhone = (client && (client.displayPhone || client.phone)) || '';
  const smsPhone = (client && (client.phone || client.displayPhone)) || '';
  const email = (client && client.email) || '';
  const parsedLinks = parseSocialAndBookingLinks(client && client.socialLinks);

  let html = templateHtml.replace(/data-palette="0[1-5]"/, `data-palette="${palette}"`);

  const patchStringField = (fieldName, newValue) => {
    if (newValue === undefined || newValue === null) return;
    const escaped = JSON.stringify(String(newValue));
    const re = new RegExp(`(${fieldName}:\\s*)"[^"]*"`);
    html = html.replace(re, `$1${escaped}`);
  };

  patchStringField('palette', palette);
  patchStringField('salonName', bizName);
  patchStringField('monogram', monogram);

  const vaultBase = `${STUDIO_ORIGIN}/assets/atelier/nails`;
  const vaultMap = {
    '01': { hero: `${vaultBase}/hero-living-static.jpg?v=20261127`, biab: `${vaultBase}/sheer-biab-architecture.jpg?v=20261123p1`, pedi: `${vaultBase}/botanical-pedicure.jpg` },
    '02': { hero: `${vaultBase}/p02/hero.jpg`, biab: `${vaultBase}/p02/biab.jpg`, pedi: `${vaultBase}/p02/pedicure.jpg` },
    '03': { hero: `${vaultBase}/p03/hero.jpg`, biab: `${vaultBase}/p03/biab.jpg`, pedi: `${vaultBase}/p03/pedicure.jpg` },
    '04': { hero: `${vaultBase}/p04/hero.jpg`, biab: `${vaultBase}/p04/biab.jpg`, pedi: `${vaultBase}/p04/pedicure.jpg` },
    '05': { hero: `${vaultBase}/p05/hero.jpg`, biab: `${vaultBase}/p05/biab.jpg`, pedi: `${vaultBase}/p05/pedicure.jpg` }
  };
  const pv = vaultMap[palette] || vaultMap['01'];
  patchStringField('hero', pv.hero);
  patchStringField('biabFeature', pv.biab);
  patchStringField('pedicureFeature', pv.pedi);
  const initialHeroImgSrc = palette === '01' ? `${vaultBase}/hero-living-clean.jpg?v=20261127` : pv.hero;
  html = html.replace(/(<img[\s\S]*?id="hero-oil-img"[\s\S]*?src=")[^"]*(")/, `$1${initialHeroImgSrc}$2`);

  const resolvedSuburb = parsedAddr.suburb || parsedAddr.street || 'Australia';
  const resolvedState = parsedAddr.state || '';
  const shortLoc = [resolvedSuburb, resolvedState].filter(Boolean).join(' ') || 'Australia';

  const safeTitleBiz = bizName.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const safeAttrBiz = safeTitleBiz.replace(/"/g, '&quot;');
  const safeLoc = shortLoc.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
  const seoTitle = `${safeAttrBiz} — Bespoke BIAB &amp; Nail Sanctuary | ${safeLoc}`;
  const seoDesc = `Experience bespoke HEMA-free BIAB overlays, fine-art manicure design, and botanical spa pedicures at ${safeAttrBiz} in ${safeLoc}. Reserve your appointment online.`;

  html = html.replace(
    /<title id="page-meta-title">[\s\S]*?<\/title>/,
    `<title id="page-meta-title">${seoTitle}</title>`
  );
  html = html.replace(
    /<meta name="description"[^>]*>/,
    `<meta name="description" id="page-meta-desc" content="${seoDesc}">`
  );
  html = html.replace(
    /<meta property="og:site_name"[^>]*>/,
    `<meta property="og:site_name" id="og-site-name" content="${safeAttrBiz}">`
  );
  html = html.replace(
    /<meta property="og:title"[^>]*>/,
    `<meta property="og:title" id="og-title" content="${seoTitle}">`
  );
  html = html.replace(
    /<meta property="og:description"[^>]*>/,
    `<meta property="og:description" id="og-desc" content="${seoDesc}">`
  );
  html = html.replace(
    /<meta property="og:image:alt"[^>]*>/,
    `<meta property="og:image:alt" id="og-image-alt" content="${safeAttrBiz} — Bespoke Nail Sanctuary">`
  );
  html = html.replace(
    /<meta name="twitter:title"[^>]*>/,
    `<meta name="twitter:title" id="tw-title" content="${seoTitle}">`
  );
  html = html.replace(
    /<meta name="twitter:description"[^>]*>/,
    `<meta name="twitter:description" id="tw-desc" content="${seoDesc}">`
  );

  if (address) {
    patchStringField('address', address);
    patchStringField('mapsQuery', `${address}, Australia`);
    patchStringField('suburb', resolvedSuburb);
    patchStringField('state', resolvedState);
    patchStringField('heroBadge', `${resolvedSuburb} • BIAB & Non-Toxic Nail Sanctuary`);
    const parkingText = parsedAddr.streetName
      ? `Convenient client parking right near ${parsedAddr.streetName} with effortless ground-level boutique arrival.`
      : `Convenient local client parking nearby in ${resolvedSuburb} with effortless boutique arrival.`;
    patchStringField('parkingNote', parkingText);
  }
  if (displayPhone) patchStringField('displayPhone', displayPhone);
  if (smsPhone) patchStringField('smsPhone', smsPhone);
  if (email) patchStringField('email', email);
  if (parsedLinks.bookingUrl) patchStringField('bookingUrl', parsedLinks.bookingUrl);
  if (parsedLinks.instagramUrl) patchStringField('instagramUrl', parsedLinks.instagramUrl);
  if (parsedLinks.instagramHandle) patchStringField('instagramHandle', parsedLinks.instagramHandle);
  if (parsedLinks.facebookUrl) patchStringField('facebookUrl', parsedLinks.facebookUrl);

  const jsonLdObj = {
    '@context': 'https://schema.org',
    '@type': 'NailSalon',
    name: bizName,
    description: `Bespoke BIAB overlays, artisanal nail artistry, and hospital-grade botanical hand & foot care in ${shortLoc}.`,
    image: '/og-share.jpg',
    priceRange: '$$',
    currenciesAccepted: 'AUD',
    telephone: displayPhone || smsPhone || '',
    address: {
      '@type': 'PostalAddress',
      streetAddress: parsedAddr.street || address || '',
      addressLocality: parsedAddr.suburb || '',
      addressRegion: parsedAddr.state || '',
      postalCode: parsedAddr.postcode || '',
      addressCountry: 'AU'
    },
    aggregateRating: {
      '@type': 'AggregateRating',
      ratingValue: '4.9',
      reviewCount: '280'
    }
  };
  const sameAs = [parsedLinks.instagramUrl, parsedLinks.facebookUrl].filter(Boolean);
  if (sameAs.length) jsonLdObj.sameAs = sameAs;
  html = html.replace(
    /<script type="application\/ld\+json" id="salon-jsonld">[\s\S]*?<\/script>/,
    `<script type="application/ld+json" id="salon-jsonld">\n${JSON.stringify(jsonLdObj, null, 2)}\n  </script>`
  );

  return html;
}

function buildManifestMarkdown(slug, client, palette = '01', uploadedFiles = []) {
  const c = client || {};
  const bizName = c.businessName || c.name || slug;
  return [
    `# ATELIER CLIENT MANIFEST — ${bizName.toUpperCase()}`,
    ``,
    `- **Slug:** \`${slug}\``,
    `- **Live Demo URL:** https://${slug}.wynnpages.com.au`,
    `- **Official Domain:** ${c.liveUrl || c.existingDomain || c.desiredDomains || 'Pending'}`,
    `- **Stripe Customer ID:** \`${c.id || 'Local Draft'}\``,
    `- **Selected Haute Couture Palette:** \`${palette}\` (\`01\` Terracotta & Gold | \`02\` Rose Silk & Rose-Gold | \`03\` Botanical Sage | \`04\` Espresso Cashmere & Brushed Gold | \`05\` Coastal Pearl & Mineral Slate)`,
    `- **Business Name:** ${bizName}`,
    `- **Display Phone:** ${c.displayPhone || c.phone || 'TBD'}`,
    `- **SMS Phone:** ${c.phone || 'TBD'}`,
    `- **Email:** ${c.email || 'TBD'}`,
    `- **Address / Suburb:** ${c.businessAddress || 'TBD'}`,
    `- **Social & Booking Links:** ${c.socialLinks || 'None provided yet'}`,
    `- **Client Preferred Colors / Vibe Notes:** ${c.brandColors || 'Curated Atelier'} | ${c.vibeLinks || 'N/A'}`,
    ``,
    `## Client Uploaded Brief Assets (\`_client_uploads/\`)`,
    uploadedFiles.length
      ? uploadedFiles.map((f) => `- **${f.kind}:** \`_client_uploads/${f.name}\` *(Inspect with \`read_file\` to transcribe real menu prices or harmonize logo)*`).join('\n')
      : `- No uploaded menu/logo files downloaded yet. Using curated Australian AUD sample menu in \`window.SALON_MENU_DATA\`.`,
    ``,
    `## Antigravity Editing Rules`,
    `1. Always preserve the **WynnPages Digital Atelier** standards in \`clients/GEMINI.md\` (oil-painting + gold-leaf aesthetic, zero emojis, italic accent heading signature).`,
    `2. Update salon details, palette, and real menu pricing inside \`<script id="atelier-salon-data">\` (\`window.ATELIER_CONFIG\` & \`window.SALON_MENU_DATA\`) in \`index.html\`.`,
    `3. Run \`node scripts/atelier-sync.mjs push ${slug}\` after editing to publish immediately to \`https://${slug}.wynnpages.com.au\`.`
  ].join('\n') + '\n';
}

async function downloadClientBriefUploads(client, clientDir) {
  const downloaded = [];
  if (!client) return downloaded;
  const assets = [
    { kind: 'Menu / Price List', id: client.menuFileId, name: client.menuFileName || 'client-menu.bin' },
    { kind: 'Brand Logo', id: client.logoFileId, name: client.logoFileName || 'client-logo.bin' },
    { kind: 'Salon Photos', id: client.photosFileId, name: client.photosFileName || 'client-photos.bin' }
  ];

  const uploadsDir = path.join(clientDir, '_client_uploads');
  for (const item of assets) {
    if (!item.id || !item.id.startsWith('file_')) continue;
    try {
      fs.mkdirSync(uploadsDir, { recursive: true });
      const safeName = item.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const url = `${STUDIO_ORIGIN}/api/file?id=${encodeURIComponent(item.id)}&name=${encodeURIComponent(safeName)}&key=${encodeURIComponent(ADMIN_KEY)}`;
      const res = await fetch(url);
      if (res.ok) {
        const buf = Buffer.from(await res.arrayBuffer());
        fs.writeFileSync(path.join(uploadsDir, safeName), buf);
        downloaded.push({ kind: item.kind, name: safeName });
      }
    } catch (_) {}
  }
  return downloaded;
}

function resolveClientTemplateKey(slug, client, flagTemplate) {
  if (flagTemplate && (flagTemplate === 'nails-atelier' || TRADIE_TEMPLATES[flagTemplate])) {
    return flagTemplate;
  }
  const tplKey = String((client && client.demoPalette) || '').trim();
  if (TRADIE_TEMPLATES[tplKey]) return tplKey;
  const searchCtx = `${slug || ''} ${(client && client.businessName) || ''} ${(client && client.name) || ''} ${(client && client.industry) || ''}`;
  const isTradie = /(water|plumb|drain|gas|elec|build|construct|tile|tiling|roof|carpenter|concret|tradie|hvac|paint|solar|fenc|landscap|tool|hardware|civil|commercial)/i.test(searchCtx);
  if (!isTradie) return 'nails-atelier';
  if (/(landscap|garden|outdoor|pool|pergola|decking|paving|turf|horticult)/i.test(searchCtx)) return 'tradie-craft-landscaping';
  if (/(build|architect|renov|luxury|home|interior|carpenter)/i.test(searchCtx)) return 'tradie-luxury';
  if (/(tile|tiling|commercial|civil|concret|steel|screed|waterproof|b2b|tool|hardware)/i.test(searchCtx)) return 'tradie-b2b';
  return 'tradie-emergency';
}

function hydrateTradieMasterHtml(templateHtml, client, slug) {
  const bizName = (client && (client.businessName || client.name)) || slug || 'Your Business';
  const safeBiz = bizName.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const initial = (bizName.replace(/[^A-Za-z]/g, '').charAt(0) || 'A').toUpperCase();
  const dPhone = (client && (client.displayPhone || client.phone)) || '1300 999 999';
  const sPhone = ((client && (client.phone || client.displayPhone)) || '1300999999').replace(/[^0-9+]/g, '');
  let html = templateHtml;
  html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeBiz} | Official Website</title>`);
  html = html.replace(/<span class="brand-monogram">A<\/span>/g, `<span class="brand-monogram">${initial}</span>`);
  html = html.replace(/RAPID PLUMBING|AURA ARCHITECTURE|APEX COMM-TILING|ELITE BUILDERS|Alder &amp; Stone Landscapes|Alder & Stone Landscapes|Alder &amp; Stone|Alder & Stone/g, safeBiz);
  html = html.replace(/1300 999 999|1800 123 456/g, dPhone);
  html = html.replace(/tel:1300999999|tel:1800123456/g, `tel:${sPhone}`);
  html = html.replace(/sms:1300999999|sms:1800123456/g, `sms:${sPhone}`);
  return html;
}

async function fetchAllRemoteClients() {
  const url = `${STUDIO_ORIGIN}/api/clients?key=${encodeURIComponent(ADMIN_KEY)}`;
  const res = await fetch(url);
  if (!res.ok) return [];
  const data = await res.json().catch(() => ({}));
  return Array.isArray(data.clients) ? data.clients : [];
}

async function fetchRemoteBundle(slugOrCid) {
  const url = `${STUDIO_ORIGIN}/api/demo-bundle?slug=${encodeURIComponent(slugOrCid)}&key=${encodeURIComponent(ADMIN_KEY)}`;
  const res = await fetch(url);
  if (!res.ok) return null;
  return res.json().catch(() => null);
}

function walkSiteFiles(dir, baseDir = dir, list = []) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name.startsWith('.') || entry.name === 'ATELIER_MANIFEST.md' || entry.name === '_client_uploads' || entry.name === 'node_modules') {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkSiteFiles(full, baseDir, list);
    } else {
      const rel = '/' + path.relative(baseDir, full).split(path.sep).join('/');
      const isText = /\.(html?|css|m?js|json|svg|txt|xml)$/i.test(entry.name);
      if (isText) {
        list.push({ path: rel, text: fs.readFileSync(full, 'utf8') });
      } else {
        list.push({ path: rel, base64: fs.readFileSync(full).toString('base64') });
      }
    }
  }
  return list;
}

async function main() {
  const { positional, flags } = parseArgs(process.argv.slice(2));
  const cmd = (positional[0] || '').toLowerCase();
  const rawTarget = positional[1] || '';

  if (cmd === 'sync-template') {
    fs.mkdirSync(path.dirname(PUBLIC_TEMPLATE_COPY), { recursive: true });
    fs.copyFileSync(TEMPLATE_HTML_PATH, PUBLIC_TEMPLATE_COPY);
    console.log(`Synced master skeleton -> ${PUBLIC_TEMPLATE_COPY}`);
    return;
  }

  if (cmd === 'pull-all') {
    const clients = await fetchAllRemoteClients().catch(() => []);
    if (!clients.length) {
      console.log('No remote clients found.');
      return;
    }
    for (const c of clients) {
      const s = slugify(c.demoSlug || c.businessName || c.name);
      if (!s) continue;
      console.log(`Pulling client "${s}"...`);
      await syncSingleClient('pull', s, flags);
    }
    return;
  }

  if (cmd === 'push-all') {
    fs.mkdirSync(path.dirname(PUBLIC_TEMPLATE_COPY), { recursive: true });
    fs.copyFileSync(TEMPLATE_HTML_PATH, PUBLIC_TEMPLATE_COPY);
    console.log(`1. Synced master skeleton -> ${PUBLIC_TEMPLATE_COPY}`);

    const entries = fs.readdirSync(CLIENTS_DIR, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.startsWith('_') || entry.name.startsWith('.')) continue;
      const slug = slugify(entry.name);
      if (!slug) continue;
      console.log(`2. Pushing client demo "${slug}" to Cloudflare KV...`);
      await syncSingleClient('push', slug, flags);
    }

    try {
      console.log('3. Committing & pushing main studio repository to GitHub (origin/main)...');
      execSync('git add -A && (git diff --cached --quiet || git commit -m "Sync Atelier templates, Before/After slider, Safari arch clip & Hero wall signage") && git push origin main', {
        cwd: ROOT_DIR,
        stdio: 'inherit'
      });
      console.log('✅ All client demos (KV) and main studio site (GitHub -> Cloudflare Workers) pushed!');
    } catch (err) {
      console.error('Git push note:', err.message);
    }
    return;
  }

  if (!cmd || !rawTarget || !['init', 'pull', 'push'].includes(cmd)) {
    console.error('Usage:\n  node scripts/atelier-sync.mjs init <slug> [--palette 01|02|03|04|05] [--template nails-atelier|tradie-emergency|tradie-luxury|tradie-b2b] [--name "Business Name"]\n  node scripts/atelier-sync.mjs pull <slug>\n  node scripts/atelier-sync.mjs pull-all\n  node scripts/atelier-sync.mjs push <slug>\n  node scripts/atelier-sync.mjs push-all\n  node scripts/atelier-sync.mjs sync-template');
    process.exit(1);
  }

  await syncSingleClient(cmd, rawTarget, flags);
}

async function syncSingleClient(cmd, rawTarget, flags = {}) {
  let remote = await fetchRemoteBundle(rawTarget).catch(() => null);
  if (cmd === 'pull' && (!remote || !remote.client)) {
    const cleanQ = slugify(rawTarget);
    if (cleanQ.length >= 4) {
      const allClients = await fetchAllRemoteClients().catch(() => []);
      const matched = allClients.find(c => {
        const cs = slugify(c.demoSlug || c.businessName || c.name);
        return cs && (cs === cleanQ || cs.startsWith(cleanQ) || cleanQ.startsWith(cs));
      });
      if (matched && matched.demoSlug) {
        console.log(`Resolved "${rawTarget}" -> CRM client "${matched.businessName || matched.name}" (slug: "${matched.demoSlug}")`);
        remote = await fetchRemoteBundle(matched.demoSlug).catch(() => null);
        rawTarget = matched.demoSlug;
      }
    }
  }
  const client = remote && remote.client ? remote.client : (flags.name ? { businessName: flags.name } : null);
  const slug = slugify((remote && remote.client && remote.client.demoSlug) || (remote && remote.slug) || rawTarget);
  const clientDir = path.join(CLIENTS_DIR, slug);
  fs.mkdirSync(clientDir, { recursive: true });

  const renderClientSkeleton = () => {
    const tplKey = resolveClientTemplateKey(slug, client, flags.template);
    if (TRADIE_TEMPLATES[tplKey] && fs.existsSync(TRADIE_TEMPLATES[tplKey])) {
      const rawTradie = fs.readFileSync(TRADIE_TEMPLATES[tplKey], 'utf8');
      return { html: hydrateTradieMasterHtml(rawTradie, client, slug), tplKey };
    }
    const palette = flags.palette || (client && client.demoPalette) || '01';
    const masterHtml = fs.readFileSync(TEMPLATE_HTML_PATH, 'utf8');
    return { html: injectClientIntoMasterHtml(masterHtml, client, palette), tplKey: palette };
  };

  if (cmd === 'init') {
    const { html, tplKey } = renderClientSkeleton();
    fs.writeFileSync(path.join(clientDir, 'index.html'), html, 'utf8');
    const bizLabel = (client && (client.businessName || client.name)) || slug;
    fs.writeFileSync(path.join(clientDir, 'favicon.svg'), buildClientFaviconSvg(bizLabel, flags.palette || '01'), 'utf8');
    const uploads = await downloadClientBriefUploads(client, clientDir);
    fs.writeFileSync(path.join(clientDir, 'ATELIER_MANIFEST.md'), buildManifestMarkdown(slug, client, tplKey, uploads), 'utf8');
    console.log(`Initialized clients/${slug}/ with template "${tplKey}".`);
    return;
  }

  if (cmd === 'pull') {
    const files = (remote && Array.isArray(remote.files)) ? remote.files : [];
    if (files.length > 0) {
      for (const f of files) {
        const cleanRel = f.path.replace(/^\/+/, '');
        const destPath = path.join(clientDir, cleanRel);
        fs.mkdirSync(path.dirname(destPath), { recursive: true });
        if (f.text !== undefined) {
          fs.writeFileSync(destPath, f.text, 'utf8');
        } else if (f.base64) {
          fs.writeFileSync(destPath, Buffer.from(f.base64, 'base64'));
        }
      }
      console.log(`Pulled ${files.length} live file(s) from KV into clients/${slug}/`);
    } else {
      const { html, tplKey } = renderClientSkeleton();
      fs.writeFileSync(path.join(clientDir, 'index.html'), html, 'utf8');
      const bizLabel = (client && (client.businessName || client.name)) || slug;
      fs.writeFileSync(path.join(clientDir, 'favicon.svg'), buildClientFaviconSvg(bizLabel, flags.palette || '01'), 'utf8');
      console.log(`No live KV bundle found yet for "${slug}" — initialized fresh "${tplKey}" skeleton + favicon.svg in clients/${slug}/.`);
    }
    const uploads = await downloadClientBriefUploads(client, clientDir);
    if (!fs.existsSync(path.join(clientDir, 'ATELIER_MANIFEST.md')) || uploads.length > 0 || client) {
      const tplKey = resolveClientTemplateKey(slug, client, flags.template);
      fs.writeFileSync(path.join(clientDir, 'ATELIER_MANIFEST.md'), buildManifestMarkdown(slug, client, flags.palette || tplKey, uploads), 'utf8');
    }
    if (uploads.length) {
      console.log(`Downloaded ${uploads.length} client brief upload(s) into clients/${slug}/_client_uploads/`);
    }
    return;
  }

  if (cmd === 'push') {
    const files = walkSiteFiles(clientDir);
    if (!files.length) {
      console.error(`No publishable files found in clients/${slug}/`);
      process.exit(1);
    }
    const payload = {
      adminKey: ADMIN_KEY,
      customerId: (client && client.id) || flags.cid || '',
      slug,
      files
    };
    const res = await fetch(`${STUDIO_ORIGIN}/api/upload-demo-bundle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      console.error('Upload failed:', data.error || res.statusText);
      process.exit(1);
    }
    console.log(`Published ${files.length} file(s) live -> ${data.demoUrl}`);
  }
}

main();
