import { DEFAULT_LOCALE, EN_PUBLISHED, type Locale } from './config.ts';

/*
 * Mappa unica degli URL tradotti: alimenta selettore della lingua, hreflang,
 * sitemap e link interni. Gli URL italiani sono quelli già pubblicati.
 *
 * ready:   la pagina inglese esiste. Finché manca, nessun link porta a un 404.
 * noindex: la pagina inglese non va indicizzata (contenuti legati al territorio
 *          o pagine già noindex in italiano): niente sitemap né hreflang.
 */
export interface RoutePair {
  it: string;
  en: string;
  ready?: true;
  noindex?: true;
}

export const ROUTES: RoutePair[] = [
  { it: '/', en: '/en', ready: true },
  { it: '/chi-siamo', en: '/en/about', ready: true },
  { it: '/servizi', en: '/en/services', ready: true },
  { it: '/portfolio', en: '/en/work', ready: true },
  { it: '/contatti', en: '/en/contact', ready: true },
  { it: '/blog', en: '/en/blog', ready: true },
  { it: '/local', en: '/en/local', ready: true, noindex: true },
  { it: '/mini-analisi', en: '/en/free-website-review', ready: true },
  { it: '/process-fit-check', en: '/en/process-fit-check', ready: true },
  { it: '/progetto-digitale-per-imprese', en: '/en/digital-projects-for-business', ready: true },
  { it: '/transizione-digitale-turismo', en: '/en/digital-transformation-for-tourism', ready: true },
  { it: '/servizi/creazione-siti-web-sassari', en: '/en/services/web-design-sassari', ready: true },
  { it: '/servizi/realizzazione-siti-ecommerce', en: '/en/services/ecommerce-development', ready: true },
  { it: '/servizi/ottimizzazione-seo-siti-web', en: '/en/services/website-seo', ready: true },
  { it: '/servizi/branding-e-grafica-siti-web', en: '/en/services/branding-and-web-graphics', ready: true },
  { it: '/servizi/accessibilita-digitale-avanzata', en: '/en/services/digital-accessibility', ready: true },
  { it: '/servizi/personalizzazione-ux-intelligenza-artificiale', en: '/en/services/ai-ux-personalisation', ready: true },
  { it: '/servizi/web-design-etico-sostenibile', en: '/en/services/sustainable-web-design', ready: true },
  { it: '/servizi/wordpress-slim-siti-statici-headless', en: '/en/services/headless-wordpress-static-sites', ready: true },
  { it: '/servizi/assistente-ai-sito-whatsapp', en: '/en/services/ai-assistant-website-whatsapp', ready: true },
  { it: '/servizi/ai-operations-pmi', en: '/en/services/ai-operations-for-smes', ready: true },
  { it: '/servizi/ai-blog-engine', en: '/en/services/ai-blog-engine', ready: true },
  { it: '/servizi/assistenza-manutenzione', en: '/en/services/support-and-maintenance', ready: true },
  { it: '/servizi/audit-rapido', en: '/en/services/website-audit', ready: true },
  { it: '/servizi/fix-performance-seo', en: '/en/services/performance-seo-fix', ready: true },
  { it: '/servizi/landing-page-professionale', en: '/en/services/landing-page-design', ready: true },
  { it: '/servizi/local-seo-booster', en: '/en/services/local-seo-booster', ready: true },
  { it: '/servizi/pre-accoglienza-digitale', en: '/en/services/digital-patient-intake', ready: true },
  { it: '/servizi/seo-locale', en: '/en/services/local-seo', ready: true },
  { it: '/servizi/siti-web', en: '/en/services/websites', ready: true },
  { it: '/servizi/social-media-marketing', en: '/en/services/social-media-marketing', ready: true },
  { it: '/servizi/sprint-ottimizzazione', en: '/en/services/optimisation-sprint', ready: true },
  { it: '/servizi/sviluppo-web-white-label', en: '/en/services/white-label-web-development', ready: true },
  { it: '/local/alghero', en: '/en/local/alghero', ready: true, noindex: true },
  { it: '/local/cagliari', en: '/en/local/cagliari', ready: true, noindex: true },
  { it: '/local/nuoro', en: '/en/local/nuoro', ready: true, noindex: true },
  { it: '/local/olbia', en: '/en/local/olbia', ready: true, noindex: true },
  { it: '/local/oristano', en: '/en/local/oristano', ready: true, noindex: true },
  { it: '/local/quartu-sant-elena', en: '/en/local/quartu-sant-elena', ready: true, noindex: true },
  { it: '/local/porto-torres', en: '/en/local/porto-torres', ready: true, noindex: true },
  { it: '/local/sassari', en: '/en/local/sassari', ready: true, noindex: true },
  { it: '/blog/ls-web-agency-media-innovator-awards-2026', en: '/en/blog/media-innovator-awards-2026', ready: true },
  { it: '/blog/google-maps-attivita-locali-controlli-seo-locale', en: '/en/blog/google-maps-local-seo-checks', ready: true },
  { it: '/blog/voucher-innovazione-sostenibilita-sassari-2026', en: '/en/blog/sassari-innovation-sustainability-voucher-2026', ready: true, noindex: true },
  { it: '/crm-leggero-pmi-quando-serve', en: '/en/blog/lightweight-crm-for-smes', ready: true },
  { it: '/blog/sito-web-cta-coerenti-interesse-visitatore', en: '/en/blog/website-ctas-that-match-visitor-intent', ready: true },
  { it: '/sito-web-acquisire-richieste-clienti', en: '/en/blog/website-that-generates-enquiries', ready: true },
  { it: '/prima-di-rifare-il-sito-mini-audit-chiarezza', en: '/en/blog/website-clarity-audit-before-redesign', ready: true },
  { it: '/perche-il-tuo-sito-non-trasmette-fiducia-in-5-secondi', en: '/en/blog/why-your-website-fails-to-build-trust', ready: true },
  { it: '/sito-lento-clienti-persi', en: '/en/blog/slow-website-lost-customers', ready: true },
  { it: '/trend-digital-marketing-2026-strategie-clienti', en: '/en/blog/digital-marketing-trends-2026', ready: true },
  { it: '/blog/ai-overviews-zero-click-geo-conversione', en: '/en/blog/ai-overviews-zero-click-geo', ready: true },
  { it: '/blog/nuova-versione-sito-ls-web-agency-veloce-ux-seo', en: '/en/blog/new-ls-web-agency-website', ready: true },
  { it: '/blog/landing-page-contatti-whatsapp-form', en: '/en/blog/landing-page-whatsapp-or-form', ready: true },
  { it: '/blog/perche-il-tuo-sito-web-non-porta-clienti', en: '/en/blog/why-your-website-brings-no-customers', ready: true },
  { it: '/blog/ai-overviews-italia-seo-2026', en: '/en/blog/ai-overviews-italy-seo-2026', ready: true },
  { it: '/blog/intelligenza-artificiale-web-design-italia', en: '/en/blog/ai-web-design-italy', ready: true },
  { it: '/blog/voucher-digitali-sassari-2025', en: '/en/blog/sassari-digital-vouchers-2025', ready: true, noindex: true },
  { it: '/blog/manus-ai-nuova-intelligenza-artificiale', en: '/en/blog/manus-ai', ready: true },
  { it: '/blog/strategie-contenuti-sito-web', en: '/en/blog/website-content-strategy', ready: true },
  { it: '/velocizzare-wordpress-2025', en: '/en/blog/speed-up-wordpress', ready: true },
  { it: '/blog/perche-sito-vetrina-non-basta-piu', en: '/en/blog/why-a-brochure-website-is-not-enough', ready: true },
  { it: '/blog/scegliere-tipo-sito-web', en: '/en/blog/choosing-the-right-type-of-website', ready: true },
  { it: '/blog/come-scegliere-web-agency', en: '/en/blog/how-to-choose-a-web-agency', ready: true },
  { it: '/blog/guida-copywriting-seo', en: '/en/blog/seo-copywriting-guide', ready: true },
  { it: '/blog/seo-tecnica-ottimizzazione-sito', en: '/en/blog/technical-seo-guide', ready: true },
  { it: '/blog/mobile-first-ottimizzazione-sito', en: '/en/blog/mobile-first-website-optimisation', ready: true },
  { it: '/blog/intelligenza-artificiale-web-design', en: '/en/blog/ai-in-web-design', ready: true },
  { it: '/blog/come-misurare-velocita-sito-web', en: '/en/blog/how-to-measure-website-speed', ready: true },
  { it: '/blog/strumenti-risorse-creare-sito-web-professionale', en: '/en/blog/tools-for-building-a-professional-website', ready: true },
  { it: '/blog/come-creare-landing-page-perfetta', en: '/en/blog/how-to-create-an-effective-landing-page', ready: true },
  { it: '/portfolio/lughe', en: '/en/work/lughe', ready: true },
  { it: '/portfolio/preventivodentale', en: '/en/work/preventivodentale', ready: true },
  { it: '/portfolio/yoartly', en: '/en/work/yoartly', ready: true },
  { it: '/portfolio/top-wild-viaggi-avventurosi', en: '/en/work/top-wild-adventure-travel', ready: true },
  { it: '/portfolio/ema-detailing-district', en: '/en/work/ema-detailing-district', ready: true },
  { it: '/portfolio/arte-senza-confini-logo-design', en: '/en/work/arte-senza-confini-logo-design', ready: true },
  { it: '/portfolio/abacos-womens-clothing-ecommerce', en: '/en/work/abacos-womens-clothing-ecommerce', ready: true },
  { it: '/portfolio/asd-sandalyon-sassari', en: '/en/work/asd-sandalyon', ready: true },
  { it: '/portfolio/luca-sanna-artista-contemporaneo', en: '/en/work/luca-sanna-contemporary-artist', ready: true },
  { it: '/portfolio/marcella-masia-artista', en: '/en/work/marcella-masia-artist', ready: true },
  { it: '/portfolio/patrizia-sabbadin-counselor-sassari', en: '/en/work/patrizia-sabbadin-counsellor', ready: true },
  { it: '/portfolio/soluzioni-digitali-chiaroveggenza-estrella-yoruba-tarot', en: '/en/work/estrella-yoruba-tarot', ready: true },
  { it: '/portfolio/valeriachelo-psicologa-sassari', en: '/en/work/valeria-chelo-psychologist', ready: true },
  { it: '/portfolio/even-flow-band-web-site', en: '/en/work/even-flow-band-website', ready: true },
  { it: '/portfolio/logo-canaplandia', en: '/en/work/canapalandia-logo', ready: true },
  { it: '/portfolio/noi-e-dessy', en: '/en/work/noi-e-dessy', ready: true },
  { it: '/portfolio/premio-arte', en: '/en/work/premio-arte', ready: true },
  { it: '/portfolio/realizzazione-logo-premio-arte', en: '/en/work/premio-arte-logo-design', ready: true },
  { it: '/portfolio/sardegna-non-solo-eventi', en: '/en/work/sardegna-non-solo-eventi', ready: true },
  { it: '/portfolio/satollo-marlow', en: '/en/work/satollo-marlow', ready: true },
  { it: '/portfolio/tema-grafico-sito-arcipelago-la-maddalena', en: '/en/work/la-maddalena-archipelago-website-theme', ready: true },
  { it: '/portfolio/canapalandia-blog', en: '/en/work/canapalandia-blog', ready: true },
  { it: '/portfolio/noi-e-biasi', en: '/en/work/noi-e-biasi', ready: true },
  { it: '/privacy', en: '/en/privacy', ready: true },
  { it: '/cookie', en: '/en/cookies', ready: true },
  { it: '/terms', en: '/en/terms', ready: true, noindex: true },
  { it: '/pagamenti', en: '/en/payments', ready: true },
  { it: '/mappa-del-sito', en: '/en/sitemap', ready: true },
  { it: '/lp/contatti-rapidi', en: '/en/lp/quick-contact', ready: true },
  { it: '/grazie', en: '/en/thank-you', ready: true, noindex: true },
  { it: '/grazie/assistente-ai', en: '/en/thank-you/ai-assistant', ready: true, noindex: true },
  { it: '/grazie/local-seo-booster', en: '/en/thank-you/local-seo-booster', ready: true, noindex: true },
  { it: '/confronto-annunci-sassari', en: '/en/sassari-listings-comparison', ready: true, noindex: true },
  { it: '/resources/bakery-brand-touchpoints', en: '/en/resources/bakery-brand-touchpoints', ready: true },
];

/**
 * Pagine generate (paginazione, categorie, tag) senza una riga propria nella mappa:
 * il selettore porta alla sezione equivalente.
 */
const SECTIONS: { it: RegExp; en: RegExp; pair: string }[] = [
  { it: /^\/portfolio\/page\//, en: /^\/en\/work\/page\//, pair: '/portfolio' },
  { it: /^\/(blog\/\d+$|category\/|tag\/)/, en: /^\/en\/blog\/(\d+$|category\/|tag\/)/, pair: '/blog' },
];

const byIt = new Map(ROUTES.map((r) => [r.it, r]));
const byEn = new Map(ROUTES.map((r) => [r.en, r]));

const normalize = (path: string) => '/' + path.replace(/^\/+|\/+$/g, '');

export function localeFromPath(path: string): Locale {
  const p = normalize(path);
  return p === '/en' || p.startsWith('/en/') ? 'en' : DEFAULT_LOCALE;
}

/** La coppia di URL a cui appartiene una pagina, in qualunque lingua. */
export function findRoute(path: string): RoutePair | undefined {
  const p = normalize(path);
  return byIt.get(p) ?? byEn.get(p);
}

/**
 * Pagina equivalente nell'altra lingua. Se non esiste ancora: la sezione, poi la
 * home. `undefined` quando nemmeno la home inglese è pronta.
 */
export function equivalentPath(path: string, target: Locale): string | undefined {
  const p = normalize(path);
  if (localeFromPath(p) === target) return p;
  const section = SECTIONS.find((s) => s.it.test(p) || s.en.test(p));
  const candidates = [findRoute(p), section && byIt.get(section.pair), byIt.get('/')];
  return candidates.find((r) => r?.ready)?.[target];
}

/**
 * Traduce un link interno italiano nella lingua richiesta, conservando query e
 * ancora. I link esterni e le pagine non ancora tradotte restano invariati.
 */
export function localizeHref(href: string, locale: Locale): string {
  if (locale === DEFAULT_LOCALE || !href.startsWith('/') || href.startsWith('//')) return href;
  const [, path, suffix] = href.match(/^([^?#]*)(.*)$/)!;
  const route = byIt.get(normalize(path));
  return route?.ready ? route[locale] + suffix : href;
}

/** Coppie da dichiarare a Google: solo pagine tradotte, indicizzabili e pubblicate. */
export function alternatesFor(path: string, published = EN_PUBLISHED): { hreflang: string; path: string }[] {
  const route = findRoute(path);
  if (!published || !route?.ready || route.noindex) return [];
  return [
    { hreflang: 'it', path: route.it },
    { hreflang: 'en', path: route.en },
    { hreflang: 'x-default', path: route.it },
  ];
}

/** Una pagina inglese è indicizzabile solo a pubblicazione avvenuta e se la mappa lo consente. */
export function isIndexable(path: string, published = EN_PUBLISHED): boolean {
  if (localeFromPath(path) === DEFAULT_LOCALE) return true;
  return published && !findRoute(path)?.noindex;
}
