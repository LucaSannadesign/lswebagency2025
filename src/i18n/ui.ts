import type { Locale } from './config.ts';

/*
 * Testi condivisi da tutte le pagine: layout, header, footer, cookie, 404.
 * L'italiano è la fonte: l'inglese deve avere le stesse chiavi (lo impone il tipo).
 * I testi delle singole pagine stanno accanto alle rispettive viste.
 */
const it = {
  layout: {
    defaultDescription:
      'Siti web strategici per PMI e professionisti: form, SEO e gestione ordinata delle richieste clienti. Da Sassari, in tutta Italia.',
    skip: 'Vai al contenuto',
    toTop: 'Torna su',
  },
  lang: { label: 'Lingua del sito' },
  header: {
    homeLink: 'LS Web Agency, torna alla home',
    mainNav: 'Navigazione principale',
    mobileNav: 'Menu mobile',
    menu: 'Menu',
    close: 'Chiudi',
    darkTheme: 'Tema scuro',
    homeTheme: 'Tema home: Editoriale. Passa a Chiaro',
    motionTitle: 'Riduci il movimento della pagina',
    motion: 'Movimento',
    motionOn: ': attivo',
    motionOff: ': ridotto',
    groupSites: 'Siti, ottimizzazione e social',
    groupAi: 'AI e strumenti',
    cardKicker: 'Non sai da dove partire?',
    cardTitle: 'Valutazione iniziale gratuita',
    cardText: 'Poche domande, una prima lettura del progetto e il passo successivo più utile.',
    cardGo: 'Inizia →',
    address: 'LS Web Agency di Luca Sanna · Via Alcide De Gasperi 3, Sassari',
  },
  footer: {
    intro: 'UX/UI, sviluppo front-end, creative development e SEO locale per professionisti e piccole imprese.',
    social: 'Social e feed',
    rss: 'Feed RSS del blog',
    where: 'Dove siamo',
    by: 'di',
    city: '07100 Sassari, Sardegna, Italia',
    vat: 'P. IVA',
    nav: 'Navigazione footer',
    navTitle: 'Navigazione',
    servicesTitle: 'Servizi principali',
    contactTitle: 'Richiedi una consulenza',
    contactText: 'Hai un progetto web, SEO o AI? Scrivimi per una prima valutazione.',
    whatsapp: 'Scrivici su WhatsApp',
    telegram: 'Scrivici su Telegram',
    cta: 'Vai al form contatti',
    rights: 'Tutti i diritti riservati.',
    legalNav: 'Link legali footer',
    privacy: 'Privacy & Cookie Policy',
    terms: 'Termini di servizio',
    sitemap: 'Mappa del sito',
    cookies: 'Gestisci preferenze cookie',
  },
  cookie: {
    kicker: 'Cookie e preferenze',
    text: 'Usiamo cookie necessari. Con il tuo consenso attiviamo anche cookie <strong>statistici</strong> e di <strong>marketing</strong> (Google e Meta).',
    read: 'Leggi la',
    policy: 'Cookie Policy',
    reject: 'Rifiuta',
    prefs: 'Preferenze',
    accept: 'Accetta tutti',
    title: 'Preferenze cookie',
    intro: 'Scegli quali categorie attivare. I cookie necessari restano sempre attivi.',
    close: 'Chiudi',
    necessary: 'Necessari',
    necessaryText: 'Sempre attivi (sicurezza, funzioni base).',
    analytics: 'Statistiche (Analytics)',
    analyticsText: 'Misura visite e performance in forma aggregata.',
    marketing: 'Marketing (Google Ads e Meta)',
    marketingText:
      'Misura i risultati dei nostri annunci su Google, Facebook e Instagram e può personalizzare la pubblicità.',
    save: 'Salva preferenze',
  },
  notFound: {
    title: 'Pagina non trovata (404)',
    description: 'La pagina richiesta non esiste o è stata spostata.',
    heading: 'Ops! Pagina non trovata',
    text: 'La pagina potrebbe essere stata rimossa o l’URL è stato digitato male.',
    home: 'Torna alla Home',
    contact: 'Contattaci',
  },
};

export type Ui = typeof it;

const en: Ui = {
  layout: {
    defaultDescription:
      'Strategic websites for small businesses and professionals: forms, SEO and a tidy way to handle enquiries. Based in Sardinia, working remotely.',
    skip: 'Skip to content',
    toTop: 'Back to top',
  },
  lang: { label: 'Site language' },
  header: {
    homeLink: 'LS Web Agency, back to home',
    mainNav: 'Main navigation',
    mobileNav: 'Mobile menu',
    menu: 'Menu',
    close: 'Close',
    darkTheme: 'Dark theme',
    homeTheme: 'Home theme: Editorial. Switch to Light',
    motionTitle: 'Reduce motion on this page',
    motion: 'Motion',
    motionOn: ': on',
    motionOff: ': reduced',
    groupSites: 'Websites, optimisation and social',
    groupAi: 'AI and tools',
    cardKicker: 'Not sure where to start?',
    cardTitle: 'Free website review',
    cardText: 'A few questions, a first look at your project and the most useful next step.',
    cardGo: 'Start →',
    address: 'LS Web Agency by Luca Sanna · Via Alcide De Gasperi 3, Sassari, Italy',
  },
  footer: {
    intro: 'UX/UI, front-end development, creative development and SEO for professionals and small businesses.',
    social: 'Social media and feed',
    rss: 'Blog RSS feed',
    where: 'Where I’m based',
    by: 'by',
    city: '07100 Sassari, Sardinia, Italy',
    vat: 'Italian VAT no.',
    nav: 'Footer navigation',
    navTitle: 'Explore',
    servicesTitle: 'Main services',
    contactTitle: 'Talk about your project',
    contactText: 'Have a web, SEO or AI project in mind? Write to me for an initial assessment.',
    whatsapp: 'Message me on WhatsApp',
    telegram: 'Message me on Telegram',
    cta: 'Go to the contact form',
    rights: 'All rights reserved.',
    legalNav: 'Footer legal links',
    privacy: 'Privacy & Cookie Policy',
    terms: 'Terms of service',
    sitemap: 'Sitemap',
    cookies: 'Manage cookie preferences',
  },
  cookie: {
    kicker: 'Cookies and preferences',
    text: 'This site uses necessary cookies. With your consent it also uses <strong>analytics</strong> and <strong>marketing</strong> cookies (Google and Meta).',
    read: 'Read the',
    policy: 'Cookie Policy',
    reject: 'Reject',
    prefs: 'Preferences',
    accept: 'Accept all',
    title: 'Cookie preferences',
    intro: 'Choose which categories to allow. Necessary cookies are always on.',
    close: 'Close',
    necessary: 'Necessary',
    necessaryText: 'Always on (security, basic features).',
    analytics: 'Analytics',
    analyticsText: 'Measures visits and performance in aggregate form.',
    marketing: 'Marketing (Google Ads and Meta)',
    marketingText:
      'Measures the results of our ads on Google, Facebook and Instagram and may personalise advertising.',
    save: 'Save preferences',
  },
  notFound: {
    title: 'Page not found (404)',
    description: 'The page you requested doesn’t exist or has been moved.',
    heading: 'Page not found',
    text: 'The page may have been removed, or the address may have been mistyped.',
    home: 'Back to home',
    contact: 'Get in touch',
  },
};

const UI: Record<Locale, Ui> = { it, en };
export const getUi = (locale: Locale): Ui => UI[locale];

/**
 * Voci di menu inglesi, per URL italiano. La struttura del menu resta una sola
 * (src/navigation.ts e C3Footer): qui c'è solo il testo, con la descrizione breve
 * usata nel pannello Servizi. Un test segnala le voci senza traduzione.
 */
export const NAV_EN: Record<string, { text: string; desc?: string }> = {
  '/': { text: 'Home' },
  '/chi-siamo': { text: 'About' },
  '/servizi': { text: 'Services' },
  '/servizi#servizi-principali': { text: 'All services' },
  '/local': { text: 'Services in Sardinia' },
  '/portfolio': { text: 'Work' },
  '/blog': { text: 'Blog' },
  '/contatti': { text: 'Contact' },
  '/mini-analisi': { text: 'Free website review' },
  '/servizi/siti-web': {
    text: 'Strategic website',
    desc: 'A website built around how customers look for you and get in touch.',
  },
  '/servizi/audit-rapido': {
    text: 'Website audit',
    desc: 'What is holding enquiries back and what to fix first, with clear priorities.',
  },
  '/servizi/sprint-ottimizzazione': {
    text: 'Optimisation sprint',
    desc: 'Targeted, verifiable improvements on the priorities found in the audit.',
  },
  '/servizi/social-media-marketing': {
    text: 'Social Media Marketing and Meta Ads',
    desc: 'Strategy, Facebook and Instagram content, and Meta Ads campaigns.',
  },
  '/servizi/ai-operations-pmi': {
    text: 'AI Operations for SMEs',
    desc: 'Lightweight automation for enquiries, replies and repetitive processes.',
  },
  '/process-fit-check': {
    text: 'Automation Fit Score',
    desc: 'Find out in a few minutes what is worth automating, and what isn’t.',
  },
  'https://digitalpresence.lswebagency.com/': {
    text: 'Digital Presence ↗',
    desc: 'The dedicated path to a complete digital presence (in Italian).',
  },
  '/servizi/ottimizzazione-seo-siti-web': { text: 'Website SEO' },
};

/** Testo di una voce di menu nella lingua corrente; senza traduzione resta l'italiano. */
export const navText = (href = '', italian = '', locale: Locale): string =>
  locale === 'en' ? (NAV_EN[href]?.text ?? italian) : italian;
export const navDesc = (href = '', italian: string | undefined, locale: Locale): string | undefined =>
  locale === 'en' ? NAV_EN[href]?.desc : italian;
