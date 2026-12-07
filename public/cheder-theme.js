/* Shared presentation layer. The quiz, scanner, scoring and card data stay in the app. */
(() => {
  'use strict';
  if (document.getElementById('chederBrand')) return;

  const BRAND = 'משחק חידון חנוכה חדר מנחם פטרבורג';
  const LEAD = 'משחק חידון חנוכה';
  const SCHOOL = 'חדר מנחם פטרבורג';
  const body = document.body;
  const normalize = value => String(value || '').replace(/\s+/g, ' ').trim();
  const candleXs = [8, 18, 28, 38, 58, 68, 78, 88];
  const flame = (x, y, i) => `<path class="cheder-flame" style="--flame-delay:${i * -.27}s" transform="translate(${x} ${y})" d="M0 0C-2 5-6 7-4 11C-2 15 3 15 5 11C7 7 3 4 0 0Z"/>`;
  const mark = `<svg class="cheder-brand-mark" viewBox="0 0 96 88" aria-hidden="true" focusable="false">
    <g class="cheder-branches" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
      <path d="M48 22V76M8 39L48 69L88 39M18 39L48 61L78 39M28 39L48 53L68 39M38 39L48 45L58 39M32 79H64M39 73H57"/>
      ${candleXs.map(x => `<path d="M${x} 29V39"/>`).join('')}
    </g>
    <g class="cheder-flames">${candleXs.map((x, i) => flame(x, 12, i)).join('')}${flame(48, 4, 8)}</g>
  </svg>`;

  function brandLines(container, leadClass, schoolClass) {
    const lead = document.createElement('span');
    lead.className = leadClass;
    lead.textContent = LEAD;
    const school = document.createElement('strong');
    school.className = schoolClass;
    school.textContent = SCHOOL;
    container.replaceChildren(lead, document.createTextNode(' '), school);
    container.dir = 'rtl';
    container.lang = 'he';
    container.setAttribute('translate', 'no');
  }

  const header = document.createElement('header');
  header.id = 'chederBrand';
  header.setAttribute('aria-label', BRAND);
  const inner = document.createElement('div');
  inner.className = 'cheder-brand-inner';
  const home = document.createElement('a');
  home.className = 'cheder-brand-home';
  home.href = '/';
  home.setAttribute('aria-label', BRAND);
  home.innerHTML = mark;
  const name = document.createElement('span');
  name.className = 'cheder-brand-name';
  brandLines(name, 'cheder-brand-lead', 'cheder-brand-school');
  home.append(name);

  const language = document.createElement('button');
  language.className = 'cheder-language';
  language.type = 'button';
  language.setAttribute('aria-label', 'עברית / Русский');
  language.innerHTML = '<span lang="he" dir="rtl">עברית</span><i aria-hidden="true">/</i><span lang="ru" dir="ltr">Русский</span>';
  function nativeLanguageButton() {
    return [...document.querySelectorAll('#eventNav button')].find(button =>
      button.textContent.includes('עברית') && button.textContent.includes('Русский'));
  }
  language.addEventListener('click', () => {
    const native = nativeLanguageButton();
    if (native) {
      native.click();
    } else {
      // Scanner pages have the same language switcher, without the host navigation.
      const next = document.documentElement.lang === 'ru' ? 'he' : 'ru';
      document.querySelector(`#languageSwitcher [data-lang="${next}"]`)?.click();
    }
    schedule();
  });
  inner.append(home, language);
  header.append(inner);
  body.prepend(header);
  body.classList.add('cheder-theme');

  function refresh() {
    if (document.title !== BRAND) document.title = BRAND;
    const mobileTitle = document.querySelector('meta[name="apple-mobile-web-app-title"]');
    if (mobileTitle && mobileTitle.content !== BRAND) mobileTitle.content = BRAND;

    for (const heading of document.querySelectorAll('#main .eventHero h1')) {
      if (heading.dataset.chederHeading !== '1' || normalize(heading.textContent) !== BRAND) {
        brandLines(heading, 'cheder-hero-lead', 'cheder-hero-school');
        heading.dataset.chederHeading = '1';
      }
    }
    for (const label of document.querySelectorAll('#top .brand > span, #launchCard h1')) {
      if (/תידון הסופגניות|Викторина пончиков/.test(label.textContent)) label.textContent = BRAND;
    }

    // Keep three primary menu choices; the same language action lives in the header.
    const native = nativeLanguageButton();
    if (native && !native.classList.contains('cheder-language-delegate')) {
      native.classList.add('cheder-language-delegate');
    }
    const lang = document.documentElement.lang === 'ru' ? 'ru' : 'he';
    if (language.dataset.language !== lang) language.dataset.language = lang;

    const scanner = document.getElementById('scanner');
    let page = scanner && !scanner.hidden ? 'scanner' : 'home';
    let phase = '';
    try {
      if (page !== 'scanner' && typeof S === 'object') page = S.page || 'home';
      if (page === 'game' && typeof active === 'function') phase = active()?.phase || '';
    } catch { /* Branding remains available before an optional game state exists. */ }
    if (body.dataset.chederPage !== page) body.dataset.chederPage = page;
    if (body.dataset.chederPhase !== phase) body.dataset.chederPhase = phase;
  }

  let pending = false;
  function schedule() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => { pending = false; refresh(); });
  }

  // Observe replaced page content, not characterData. This coexists with the app's
  // translation observer and never rewrites live counts or question/answer text.
  const pages = new MutationObserver(schedule);
  const main = document.getElementById('main');
  if (main) pages.observe(main, { childList: true, subtree: true });
  const nav = document.getElementById('eventNav');
  if (nav) pages.observe(nav, { childList: true });
  const scanner = document.getElementById('scanner');
  if (scanner) pages.observe(scanner, { childList: true, attributes: true, attributeFilter: ['hidden'] });
  new MutationObserver(schedule).observe(document.documentElement, {
    attributes: true, attributeFilter: ['lang']
  });
  refresh();
})();
