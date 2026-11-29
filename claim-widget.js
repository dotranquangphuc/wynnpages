/**
 * WynnPages Atelier — Outbound Demo "Claim This Website - $599 AUD" Floating Bar Widget
 * Usage on any Demo Site:
 * <script src="https://wynnpages.com.au/claim-widget.js" data-cid="cus_XXX" data-email="client@example.com" data-name="Business Name"></script>
 */
(function () {
  if (document.getElementById('wynnpages-claim-bar')) return;

  const currentScript = document.currentScript || document.querySelector('script[src*="claim-widget.js"]');
  const urlParams = new URLSearchParams(window.location.search);

  const cid = (currentScript && currentScript.getAttribute('data-cid')) || urlParams.get('cid') || urlParams.get('client_id') || '';
  const email = (currentScript && currentScript.getAttribute('data-email')) || urlParams.get('email') || '';
  const rawBiz = String((currentScript && currentScript.getAttribute('data-name')) || urlParams.get('name') || 'Your Business').trim();
  const bizName = (rawBiz === rawBiz.toLowerCase()) ? rawBiz.replace(/\b\w/g, (c) => c.toUpperCase()) : rawBiz;
  const checkoutUrlOverride = (currentScript && currentScript.getAttribute('data-checkout-url')) || '';
  const hostLower = (window.location.hostname || '').toLowerCase();
  const pathMatch = (window.location.pathname || '').match(/^\/d\/([^/]+)/i);
  const hostSlug = hostLower.endsWith('.wynnpages.com.au') && hostLower !== 'wynnpages.com.au' && hostLower !== 'www.wynnpages.com.au'
    ? hostLower.split('.')[0]
    : '';
  const clientSlug = ((currentScript && currentScript.getAttribute('data-slug')) || urlParams.get('slug') || (pathMatch && pathMatch[1]) || hostSlug || cid || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

  const claimHref = checkoutUrlOverride ||
    `https://wynnpages.com.au/api/claim?cid=${encodeURIComponent(cid)}&slug=${encodeURIComponent(clientSlug)}&email=${encodeURIComponent(email)}&name=${encodeURIComponent(bizName)}&demo=${encodeURIComponent(window.location.href)}`;
  const revisionHref = `https://wynnpages.com.au/revision?client_id=${encodeURIComponent(cid)}&email=${encodeURIComponent(email)}`;

  if (!document.getElementById('wynnpages-claim-glass-style')) {
    const gStyle = document.createElement('style');
    gStyle.id = 'wynnpages-claim-glass-style';
    gStyle.textContent = '#atelier-float-dock{display:none!important;opacity:0!important;pointer-events:none!important;}#atelier-nav-shell{min-width:0!important;}#atelier-nav-shell>a:first-child{min-width:0!important;flex:1 1 auto!important;overflow:hidden!important;}#atelier-nav-shell>a:first-child>div:last-child{min-width:0!important;flex:1 1 auto!important;overflow:hidden!important;}#nav-salon-name{display:block!important;min-width:0!important;white-space:nowrap!important;overflow:hidden!important;text-overflow:ellipsis!important;max-width:100%!important;font-size:clamp(15px,4.2vw,22px)!important;line-height:1.15!important;}#nav-salon-sub{display:block!important;min-width:0!important;white-space:nowrap!important;overflow:hidden!important;text-overflow:ellipsis!important;max-width:100%!important;}#atelier-header button[data-open-booking],header button[data-open-booking]{white-space:nowrap!important;flex-shrink:0!important;display:inline-flex!important;align-items:center!important;gap:6px!important;padding-left:14px!important;padding-right:14px!important;}#atelier-header button[data-open-booking] svg:not(:first-child),header button[data-open-booking] svg:not(:first-child),#atelier-header button[data-open-booking] .wynn-merged-phone-icon~svg,header button[data-open-booking] .wynn-merged-phone-icon~svg{display:none!important;}#atelier-header #btn-mobile-menu,header #btn-mobile-menu{flex-shrink:0!important;}@keyframes wynn-claim-pill-breathe{0%,100%{box-shadow:0 20px 48px -12px rgba(28,17,12,0.38),0 4px 16px rgba(43,25,18,0.20),0 0 0 0 rgba(235,192,92,0.18),inset 0 1px 0 rgba(255,248,236,0.28),inset 0 -1px 0 rgba(212,155,40,0.16);}50%{box-shadow:0 20px 48px -12px rgba(28,17,12,0.42),0 6px 22px rgba(200,138,27,0.26),0 0 14px rgba(235,192,92,0.28),inset 0 1px 0 rgba(255,248,236,0.36),inset 0 -1px 0 rgba(212,155,40,0.26);}}@keyframes wynn-bar-collapse-apple{0%{transform:translateX(-50%) translateY(0) scale(1);opacity:1;animation-timing-function:cubic-bezier(0.33,1,0.68,1);}26%{transform:translateX(-50%) translateY(-8px) scale(1.012);opacity:1;animation-timing-function:cubic-bezier(0.55,0,0.28,1);}100%{transform:translateX(-50%) translateY(calc(100% + 48px)) scale(0.93);opacity:0;}}@keyframes wynn-bar-expand-apple{0%{transform:translateX(-50%) translateY(calc(100% + 42px)) scale(0.92);opacity:0;animation-timing-function:cubic-bezier(0.22,1,0.36,1);}60%{transform:translateX(-50%) translateY(-8px) scale(1.012);opacity:1;animation-timing-function:cubic-bezier(0.42,0,0.58,1);}82%{transform:translateX(-50%) translateY(2.5px) scale(0.997);opacity:1;animation-timing-function:cubic-bezier(0.25,1,0.5,1);}100%{transform:translateX(-50%) translateY(0) scale(1);opacity:1;}}@keyframes wynn-pill-enter-apple{0%{transform:translateX(-50%) translateY(28px) scale(0.88);opacity:0;animation-timing-function:cubic-bezier(0.22,1,0.36,1);}62%{transform:translateX(-50%) translateY(-5px) scale(1.028);opacity:1;animation-timing-function:cubic-bezier(0.42,0,0.58,1);}84%{transform:translateX(-50%) translateY(1.5px) scale(0.995);opacity:1;animation-timing-function:cubic-bezier(0.25,1,0.5,1);}100%{transform:translateX(-50%) translateY(0) scale(1);opacity:1;}}@keyframes wynn-pill-exit-apple{0%{transform:translateX(-50%) translateY(0) scale(1);opacity:1;animation-timing-function:cubic-bezier(0.33,1,0.68,1);}28%{transform:translateX(-50%) translateY(-5px) scale(1.03);opacity:1;animation-timing-function:cubic-bezier(0.55,0,0.28,1);}100%{transform:translateX(-50%) translateY(26px) scale(0.88);opacity:0;}}#wynnpages-claim-bar{transform:translateX(-50%) translateY(0);opacity:1;transform-origin:50% 100%;will-change:transform,opacity;}#wynnpages-claim-bar.is-collapsed{transform:translateX(-50%) translateY(calc(100% + 48px)) scale(0.93);opacity:0;pointer-events:none;}#wynnpages-claim-bar.anim-collapsing{animation:wynn-bar-collapse-apple 0.72s forwards;pointer-events:none;}#wynnpages-claim-bar.anim-expanding{animation:wynn-bar-expand-apple 0.82s 0.06s both;}#wynnpages-claim-restore{transform:translateX(-50%) translateY(16px);opacity:0;pointer-events:none;transform-origin:50% 100%;will-change:transform,opacity;}#wynnpages-claim-restore.wynn-pill-visible{opacity:1;transform:translateX(-50%) translateY(0);pointer-events:auto;animation:wynn-claim-pill-breathe 3.6s ease-in-out infinite;}#wynnpages-claim-restore.wynn-pill-visible.anim-entering{animation:wynn-pill-enter-apple 0.72s 0.18s both,wynn-claim-pill-breathe 3.6s ease-in-out 0.9s infinite;}#wynnpages-claim-restore.anim-exiting{animation:wynn-pill-exit-apple 0.48s forwards;pointer-events:none;}';
    (document.head || document.documentElement).appendChild(gStyle);
  }

  const bar = document.createElement('div');
  bar.id = 'wynnpages-claim-bar';
  bar.style.cssText = [
    'position:fixed',
    'bottom:calc(20px + env(safe-area-inset-bottom,0px))',
    'left:50%',
    'z-index:2147483647',
    'width:calc(100% - 28px)',
    'max-width:820px',
    'background:linear-gradient(135deg,rgba(54,32,23,0.72) 0%,rgba(38,22,16,0.76) 100%) !important',
    'backdrop-filter:blur(28px) saturate(190%) !important',
    '-webkit-backdrop-filter:blur(28px) saturate(190%) !important',
    'color:#fcf9f3',
    'border:1px solid rgba(235,192,92,0.44) !important',
    'border-radius:22px',
    'padding:22px 20px 14px 20px',
    'box-shadow:0 22px 50px -10px rgba(28,17,12,0.38),0 4px 16px rgba(43,25,18,0.20),inset 0 1px 0 rgba(255,248,236,0.28),inset 0 -1px 0 rgba(212,155,40,0.16) !important',
    'display:flex',
    'flex-wrap:wrap',
    'align-items:center',
    'justify-content:space-between',
    'gap:12px 16px',
    'font-family:-apple-system,BlinkMacSystemFont,"Plus Jakarta Sans","Segoe UI",Roboto,sans-serif',
    'box-sizing:border-box'
  ].join(';');

  const restoreTab = document.createElement('button');
  restoreTab.id = 'wynnpages-claim-restore';
  restoreTab.type = 'button';
  restoreTab.setAttribute('aria-label', 'Expand website banner');
  restoreTab.innerHTML = '<span style="width:6px;height:6px;border-radius:9999px;background:#C85A32;box-shadow:0 0 8px rgba(200,90,50,0.95);flex-shrink:0;"></span><svg width="12" height="7" viewBox="0 0 18 10" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M2 8L9 2L16 8"/></svg><span>Claim This Website <span style="color:#f3a683;font-weight:800;">&mdash; $599</span></span>';
  restoreTab.style.cssText = [
    'position:fixed',
    'left:50%',
    'bottom:calc(14px + env(safe-area-inset-bottom,0px))',
    'z-index:2147483646',
    'display:inline-flex',
    'align-items:center',
    'justify-content:center',
    'gap:7px',
    'background:linear-gradient(135deg,rgba(54,32,23,0.74) 0%,rgba(38,22,16,0.78) 100%) !important',
    'backdrop-filter:blur(28px) saturate(190%) !important',
    '-webkit-backdrop-filter:blur(28px) saturate(190%) !important',
    'color:rgba(255,255,255,0.96)',
    'border:1px solid rgba(235,192,92,0.55) !important',
    'border-radius:9999px',
    'padding:9px 18px',
    'font-family:-apple-system,BlinkMacSystemFont,"Plus Jakarta Sans","Segoe UI",Roboto,sans-serif',
    'font-size:12.5px',
    'font-weight:700',
    'letter-spacing:0.01em',
    'white-space:nowrap',
    'box-shadow:0 20px 48px -12px rgba(28,17,12,0.38),0 4px 16px rgba(43,25,18,0.20),inset 0 1px 0 rgba(255,248,236,0.28),inset 0 -1px 0 rgba(212,155,40,0.16) !important',
    'cursor:pointer'
  ].join(';');

  function renderBarHtml(isPaid, isFlashDeal) {
    const dealHref = checkoutUrlOverride ||
      `https://wynnpages.com.au/api/claim?cid=${encodeURIComponent(cid)}&slug=${encodeURIComponent(clientSlug)}${isFlashDeal ? '&deal=flash50' : ''}&email=${encodeURIComponent(email)}&name=${encodeURIComponent(bizName)}&demo=${encodeURIComponent(window.location.href)}`;
    const collapseHandleHtml = `
      <button type="button" id="wynnpages-claim-collapse" title="Minimise bar" aria-label="Minimise bar" style="position:absolute;top:6px;left:50%;transform:translateX(-50%);background:transparent;border:none;padding:2px 16px;margin-bottom:6px;color:#ffffff;opacity:0.65;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;transition:opacity 0.2s ease,transform 0.2s ease;line-height:1;">
        <svg width="15" height="8" viewBox="0 0 18 10" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M2 2L9 8L16 2"/></svg>
      </button>
    `;
    const isNarrow = window.innerWidth <= 640;
    bar.style.padding = isNarrow ? '22px 14px 12px 14px' : '22px 20px 14px 20px';
    if (isPaid) {
      bar.style.setProperty('background', 'rgba(16,31,24,0.62)', 'important');
      bar.style.setProperty('border', '1.5px solid rgba(52,211,153,0.48)', 'important');
      restoreTab.innerHTML = '<span style="width:6px;height:6px;border-radius:9999px;background:#34d399;box-shadow:0 0 8px rgba(52,211,153,0.9);flex-shrink:0;"></span><svg width="12" height="7" viewBox="0 0 18 10" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M2 8L9 2L16 8"/></svg><span>Next Step &bull; Setup Content</span>';
      bar.innerHTML = `
        ${collapseHandleHtml}
        <div style="display:flex;align-items:center;gap:12px;min-width:0;flex:1 1 240px;">
          <a href="https://wynnpages.com.au" target="_blank" rel="noopener" style="width:40px;height:40px;border-radius:12px;background:#059669;display:flex;align-items:center;justify-content:center;flex-shrink:0;text-decoration:none;border:1px solid rgba(167,243,208,0.55);overflow:hidden;padding:3.5px;" title="Visit WynnPages Studio (wynnpages.com.au)">
            <img src="https://wynnpages.com.au/assets/favicon-light.png" alt="WynnPages Atelier" style="width:100%;height:100%;object-fit:contain;display:block;">
          </a>
          <div style="min-width:0;">
            <div style="font-size:10px;text-transform:uppercase;letter-spacing:0.08em;color:#6ee7b7;font-weight:800;margin-bottom:2px;">🎉 OFFICIALLY CLAIMED &bull; 100% CLIENT OWNERSHIP</div>
            <div style="font-size:14.5px;font-weight:800;color:#ffffff;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">🎉 This website has been officially claimed!</div>
          </div>
        </div>
        <div style="display:flex;align-items:center;justify-content:center;gap:8px;flex-shrink:0;${isNarrow ? 'width:100%;' : ''}">
          <a href="${revisionHref}" style="${isNarrow ? 'width:100%;justify-content:center;text-align:center;' : ''}background:linear-gradient(135deg,#059669 0%,#047857 100%);color:#ffffff;text-decoration:none;font-size:12.5px;font-weight:800;padding:11px 18px;border-radius:13px;white-space:normal;flex-shrink:0;box-shadow:0 6px 18px rgba(5,150,105,0.45);display:inline-flex;align-items:center;gap:6px;">
            <span>👉 Click here to proceed to the next step (Customise Content &amp; Domain Setup)</span>
          </a>
        </div>
      `;
    } else {
      bar.innerHTML = `
        ${collapseHandleHtml}
        <div style="display:flex;align-items:center;gap:12px;min-width:0;flex:1 1 240px;">
          <a href="https://wynnpages.com.au" target="_blank" rel="noopener" style="width:40px;height:40px;border-radius:12px;background:#96432b;display:flex;align-items:center;justify-content:center;flex-shrink:0;text-decoration:none;border:1px solid rgba(232,185,72,0.45);overflow:hidden;padding:3.5px;box-shadow:0 4px 14px rgba(0,0,0,0.35);transition:all 0.2s ease;" title="Visit WynnPages Studio (wynnpages.com.au)">
            <img src="https://wynnpages.com.au/assets/favicon-light.png" alt="WynnPages Atelier" style="width:100%;height:100%;object-fit:contain;display:block;">
          </a>
          <div style="min-width:0;">
            <div style="display:flex;align-items:center;gap:5px;flex-wrap:nowrap;white-space:nowrap;overflow:hidden;margin-bottom:2px;">
              <a href="https://wynnpages.com.au" target="_blank" rel="noopener" style="font-size:10px;text-transform:uppercase;letter-spacing:0.08em;color:#e8b948;font-weight:800;background:rgba(232,185,72,0.12);border:1px solid rgba(232,185,72,0.3);padding:1px 6px;border-radius:5px;text-decoration:none;display:inline-flex;align-items:center;gap:3px;flex-shrink:0;" title="Visit WynnPages Studio">
                <span>wynnpages.com.au</span>
                <svg style="width:9px;height:9px;" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M3.5 8.5L8.5 3.5M8.5 3.5H4.5M8.5 3.5V7.5"/>
                </svg>
              </a>
              <span style="font-size:8px;color:rgba(251,222,185,0.4);flex-shrink:0;">&bull;</span>
              <span style="font-size:10px;text-transform:uppercase;letter-spacing:0.06em;color:rgba(251,222,185,0.85);font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">Bespoke Demo &bull; No Monthly Fees</span>
            </div>
            <div style="display:flex;align-items:baseline;gap:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
              <span style="font-size:11px;font-weight:600;color:#b8b0a5;letter-spacing:0.03em;text-transform:uppercase;flex-shrink:0;">Exclusively for</span>
              <strong style="font-size:16px;font-weight:800;color:#ffffff;letter-spacing:-0.01em;overflow:hidden;text-overflow:ellipsis;">${bizName.replace(/</g, '&lt;')}</strong>
            </div>
            <div style="font-size:10.5px;color:#e6dccb;font-weight:500;margin-top:3px;display:flex;align-items:flex-start;gap:5px;line-height:1.35;white-space:normal;">
              <span style="color:#34d399;font-weight:800;flex-shrink:0;">✓</span>
              <span>100% tailored with your real photos &amp; menu</span>
            </div>
          </div>
        </div>
        <div style="display:flex;${isNarrow ? 'flex-direction:column;width:100%;align-items:center;' : 'flex-direction:row;align-items:center;'}gap:8px;flex-shrink:0;">
          <a id="wynnpages-claim-btn" href="${dealHref}" style="${isNarrow ? 'width:100%;justify-content:center;text-align:center;' : ''}background:linear-gradient(135deg,#8B3A22 0%,#6E2C1A 100%) !important;opacity:1 !important;color:#ffffff;text-decoration:none;font-size:13px;font-weight:800;padding:12px 22px;border-radius:13px;white-space:nowrap;flex-shrink:0;border:1px solid rgba(251,222,185,0.36);box-shadow:0 10px 26px rgba(110,44,26,0.5),0 4px 12px rgba(0,0,0,0.28);transition:all 0.2s ease;display:inline-flex;align-items:center;gap:6px;box-sizing:border-box;">
            <span>${isFlashDeal ? 'Claim Website &mdash; $299 AUD (Save 50%)' : 'Claim This Website &mdash; $599 AUD'}</span>
            <span>&rarr;</span>
          </a>
        </div>
      `;
    }
    const collapseBtn = document.getElementById('wynnpages-claim-collapse');
    if (collapseBtn) {
      collapseBtn.addEventListener('mouseenter', function () {
        collapseBtn.style.opacity = '1';
      });
      collapseBtn.addEventListener('mouseleave', function () {
        collapseBtn.style.opacity = '0.65';
      });
      collapseBtn.addEventListener('click', function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        setBarCollapsed(true, 'user-collapse');
      });
    }
    const btn = document.getElementById('wynnpages-claim-btn');
    if (btn) {
      btn.addEventListener('click', function () {
        sendWynnTrack('claim_click');
        btn.style.opacity = '0.85';
        btn.innerHTML = '<span>Opening Secure Checkout...</span>';
      });
    }
  }

  let isMobileView = window.innerWidth <= 640;
  let isPaidBarState = false;
  let isBarCollapsed = false;
  let hasAutoExpandedOnScroll = false;
  let userDismissed = false;
  let manuallyExpandedAtTop = false;
  let footerReopened = false;
  let manualCollapsedAt = 0;
  let isInitialized = false;
  function setBarCollapsed(collapsed, reason) {
    const targetCollapsed = Boolean(collapsed);
    if (isInitialized && targetCollapsed === isBarCollapsed) return;
    isBarCollapsed = targetCollapsed;
    if (isBarCollapsed) {
      bar.classList.add('is-collapsed');
      bar.classList.remove('anim-expanding');
      restoreTab.classList.add('wynn-pill-visible');
      restoreTab.classList.remove('anim-exiting');
      if (isInitialized) {
        bar.classList.remove('anim-collapsing');
        void bar.offsetWidth;
        bar.classList.add('anim-collapsing');
        restoreTab.classList.remove('anim-entering');
        void restoreTab.offsetWidth;
        restoreTab.classList.add('anim-entering');
      }
      document.body.classList.remove('wynn-claim-expanded');
      document.body.classList.add('wynn-claim-collapsed');
      if (reason === 'user-collapse') {
        userDismissed = true;
        manuallyExpandedAtTop = false;
        manualCollapsedAt = Date.now();
        footerReopened = false;
      }
    } else {
      bar.classList.remove('is-collapsed', 'anim-collapsing');
      restoreTab.classList.remove('wynn-pill-visible', 'anim-entering');
      if (isInitialized) {
        bar.classList.remove('anim-expanding');
        void bar.offsetWidth;
        bar.classList.add('anim-expanding');
        restoreTab.classList.remove('anim-exiting');
        void restoreTab.offsetWidth;
        restoreTab.classList.add('anim-exiting');
      }
      document.body.classList.add('wynn-claim-expanded');
      document.body.classList.remove('wynn-claim-collapsed');
      if (reason === 'user-expand') {
        userDismissed = false;
        if ((window.scrollY || window.pageYOffset || 0) < 260) {
          manuallyExpandedAtTop = true;
        }
      }
    }
  }

  function sendWynnTrack(evType) {
    try {
      if (!clientSlug && !cid) return;
      var q = window.location.search || '';
      if (q.indexOf('admin=') !== -1 || q.indexOf('preview=') !== -1 || q.indexOf('bar=1') !== -1) return;
      if (document.cookie && /(?:^|;\s*)wynn_admin=1(?:;|$)/.test(document.cookie)) return;
      if (window.localStorage && window.localStorage.getItem('wynn_admin_key')) return;
      var payload = JSON.stringify({ slug: clientSlug, clientId: cid || clientSlug, eventType: evType || 'demo_view' });
      var ep = 'https://wynnpages.com.au/api/track?slug=' + encodeURIComponent(clientSlug) + '&type=' + encodeURIComponent(evType || 'demo_view');
      if (navigator.sendBeacon) {
        if (navigator.sendBeacon(ep, new Blob([payload], { type: 'application/json' }))) return;
      }
      fetch(ep, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payload, keepalive: true }).catch(function () { });
    } catch (_) { }
  }

  function mount() {
    renderBarHtml(false);
    document.body.appendChild(bar);
    document.body.appendChild(restoreTab);

    if (isMobileView && !isPaidBarState && (window.scrollY || window.pageYOffset || 0) < 260) {
      setBarCollapsed(true, 'init-mobile');
    } else {
      setBarCollapsed(false, 'init');
    }
    isInitialized = true;

    try {
      var hdrBookBtn = document.querySelector('#atelier-header button[data-open-booking], header button[data-open-booking]');
      if (hdrBookBtn) {
        var svgs = hdrBookBtn.querySelectorAll('svg');
        svgs.forEach(function (s, idx) {
          if (s.closest('.wynn-merged-phone-icon')) return;
          if (s.getAttribute('viewBox') === '0 0 16 16' || s.innerHTML.indexOf('M3.5 8h9') !== -1 || idx > 0) {
            s.remove();
          }
        });
        if (!hdrBookBtn.querySelector('.wynn-merged-phone-icon') && !hdrBookBtn.querySelector('path[d*="22 16.92"]')) {
          var phoneSpan = document.createElement('span');
          phoneSpan.className = 'wynn-merged-phone-icon';
          phoneSpan.style.cssText = 'display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;';
          phoneSpan.innerHTML = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"/></svg>';
          hdrBookBtn.insertBefore(phoneSpan, hdrBookBtn.firstChild);
        }
      }
    } catch (_) { }

    restoreTab.addEventListener('click', function () {
      setBarCollapsed(false, 'user-expand');
    });

    var touchStartY = 0;
    var touchStartX = 0;
    bar.addEventListener('touchstart', function (ev) {
      if (ev.touches && ev.touches.length === 1) {
        touchStartY = ev.touches[0].clientY;
        touchStartX = ev.touches[0].clientX;
      }
    }, { passive: true });
    bar.addEventListener('touchend', function (ev) {
      if (ev.changedTouches && ev.changedTouches.length === 1) {
        var deltaY = ev.changedTouches[0].clientY - touchStartY;
        var deltaX = ev.changedTouches[0].clientX - touchStartX;
        if (deltaY > 26 && Math.abs(deltaY) > Math.abs(deltaX) * 1.2) {
          setBarCollapsed(true, 'user-collapse');
        }
      }
    }, { passive: true });

    window.addEventListener('scroll', function () {
      var sy = window.scrollY || window.pageYOffset || 0;
      var docH = Math.max(document.body.scrollHeight, document.documentElement.scrollHeight);
      var scrollable = Math.max(1, docH - window.innerHeight);
      var scrollRatio = sy / scrollable;
      var revealThreshold = Math.min(360, Math.max(220, window.innerHeight * 0.42));
      if (isBarCollapsed && !userDismissed && (sy >= revealThreshold || scrollRatio >= 0.25)) {
        hasAutoExpandedOnScroll = true;
        setBarCollapsed(false, 'scroll-reveal');
        return;
      }
      if (isMobileView && !isPaidBarState && !isBarCollapsed && sy < 110 && hasAutoExpandedOnScroll && !manuallyExpandedAtTop) {
        setBarCollapsed(true, 'top-tuck');
        return;
      }
      if (isBarCollapsed && userDismissed) {
        if (!footerReopened && (Date.now() - manualCollapsedAt > 2000) && (sy + window.innerHeight >= docH - 130)) {
          footerReopened = true;
          setBarCollapsed(false, 'footer-reveal');
        } else if (sy + window.innerHeight < docH - 360) {
          footerReopened = false;
        }
      }
    }, { passive: true });

    if (cid || clientSlug) {
      fetch(`https://wynnpages.com.au/api/demo-status?cid=${encodeURIComponent(cid)}&slug=${encodeURIComponent(clientSlug)}`)
        .then(function (r) { return r.json(); })
        .then(function (st) {
          if (st && st.found && st.isPaid) {
            isPaidBarState = true;
            renderBarHtml(true, false);
            setBarCollapsed(false, 'paid');
          } else if (st && st.found && st.isFlashDeal) {
            restoreTab.innerHTML = '<span style="width:6px;height:6px;border-radius:9999px;background:#C85A32;box-shadow:0 0 8px rgba(200,90,50,0.95);flex-shrink:0;"></span><svg width="12" height="7" viewBox="0 0 18 10" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M2 8L9 2L16 8"/></svg><span>50% Off Deal &bull; <span style="color:#f3a683;font-weight:800;">$299 AUD</span></span>';
            renderBarHtml(false, true);
          }
        })
        .catch(function () { });
    }

    var ssKey = 'wynn_dv_ss_' + (clientSlug || cid);
    var tracked = false;
    try { tracked = Boolean(window.sessionStorage && window.sessionStorage.getItem(ssKey)); } catch (_) { }
    var delayReady = false;
    var humanInteracted = false;
    function tryHumanTrack() {
      if (tracked || !delayReady || !humanInteracted) return;
      tracked = true;
      try { if (window.sessionStorage) window.sessionStorage.setItem(ssKey, String(Date.now())); } catch (_) { }
      sendWynnTrack('demo_view');
    }
    if (!tracked) {
      setTimeout(function () {
        delayReady = true;
        tryHumanTrack();
      }, 3000);
      var onHuman = function (ev) {
        if (!ev || ev.isTrusted === false) return;
        humanInteracted = true;
        tryHumanTrack();
      };
      var firstMoveX = null;
      var firstMoveY = null;
      var onPointerMove = function (ev) {
        if (!ev || ev.isTrusted === false) return;
        if (firstMoveX === null) {
          firstMoveX = ev.clientX;
          firstMoveY = ev.clientY;
          return;
        }
        if (Math.abs(ev.clientX - firstMoveX) + Math.abs(ev.clientY - firstMoveY) > 12) {
          humanInteracted = true;
          window.removeEventListener('mousemove', onPointerMove, true);
          tryHumanTrack();
        }
      };
      ['pointerdown', 'touchstart', 'wheel', 'keydown'].forEach(function (evName) {
        window.addEventListener(evName, onHuman, { once: true, passive: true });
      });
      window.addEventListener('mousemove', onPointerMove, { passive: true, capture: true });
    }
  }

  if (document.body) {
    mount();
  } else {
    window.addEventListener('DOMContentLoaded', mount);
  }
})();
