// build-landing.mjs — statiske buyer-intent landingssider på rot (dronelappen.app/<slug>/)
// Leser content/landing/*.md (frontmatter: title, description, h1, slug; body med
// faktaboks/CTA/FAQ i markdown), skriver public/<slug>/index.html (rot-nivå, IKKE /blogg/)
// + oppdaterer public/sitemap.xml. Kjøres før `vite build` (se package.json).
// FAQ parses fra "### " under "## Ofte stilte spørsmål" -> FAQPage JSON-LD (schema == synlig).
// Null impact på React-bundelen: alt under public/ kopieres som statiske filer, servert
// av Vercel FØR SPA-rewriten i vercel.json.
//
// Frontmatter:
//   title:       (påkrevd) SEO <title> + og:title
//   description: (påkrevd) meta description
//   h1:          (påkrevd) synlig H1 (kan avvike fra title)
//   slug:        (valgfri, ellers filnavn uten .md)

import { marked } from 'marked'
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs'
import { join, dirname, basename } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const CONTENT = join(ROOT, 'content', 'landing')
const PUBLIC = join(ROOT, 'public')
const SITE = 'https://dronelappen.app'

// ---- Pris ----------------------------------------------------------------
// Speiler src/lib/pricing.js og supabase/functions/create-checkout/index.ts.
// Endres én, MÅ alle tre endres i samme commit.
//
// Landingssidene er statiske og bygges bare ved deploy. For at de ikke skal
// stå og reklamere med gammel pris hvis ingen deployer 15. august, skrives
// prisen ut i <span class="dl-pris"> og et lite inline-skript retter den ved
// visning etter skiftetidspunktet. Da er siden korrekt uansett.
const PRICE_INCREASE_AT = '2026-08-15T00:00:00+02:00'
const PRICE_BEFORE = 249
const PRICE_AFTER = 349
const PRIS = Date.now() >= Date.parse(PRICE_INCREASE_AT) ? PRICE_AFTER : PRICE_BEFORE
// Lanseringspris med STS til og med 30.11.2026, deretter full pakke 449 kr
// (Frode 13.10.2026). Speiler STS_TIER_AT i src/lib/pricing.js. Prisen i dag
// er fortsatt 349 kr; selve nivåbyttet bygges i november. PRIS_SCRIPT fjerner
// varselet ved visning etter datoen, så statiske sider aldri lover en frist
// som er passert.
const STS_TIER_AT = '2026-12-01T00:00:00+01:00'
const PRICE_FULL_AFTER = 449
const PRIS_VARSEL_HTML =
  PRIS === PRICE_BEFORE
    ? `<p class="dl-prisvarsel"><strong>Prisen øker til ${PRICE_AFTER} kr 15. august 2026.</strong> Kjøper du før det, beholder du dagens pris i hele tilgangsperioden.</p>`
    : Date.now() < Date.parse(STS_TIER_AT)
      ? `<p class="dl-prisvarsel"><strong>Lanseringspris til 30. november 2026: ${PRIS} kr for alt, også STS.</strong> Fra 1. desember koster pakken med STS ${PRICE_FULL_AFTER} kr. Kjøper du før det, har du STS med i hele tilgangsperioden på 12 måneder.</p>`
      : ''

// ---- To nivåer fra 1.12.2026 ------------------------------------------------
// @@NIVA:tekst før byttet||tekst etter byttet@@ i markdown, frontmatter og
// kjøpssidene (content/kjopssider/). Velges ved bygg. Sidene er statiske, så
// byttet krever et bygg etter midnatt 1.12 (planlagt). I mellomtiden er
// direktelenkene trygge: appen starter ikke kjøp fra ?kjop=1 uten &plan=
// etter byttet (src/pages/Home.jsx), så en side fra før byttet kan ikke
// selge A2 under teksten «alt, også STS».
const TIERS_BYGG = Date.now() >= Date.parse(STS_TIER_AT)
const PRICE_STS_UPGRADE = 149
function niva(str) {
  return String(str).replace(/@@NIVA:([\s\S]*?)\|\|([\s\S]*?)@@/g, (_, for_, etter) => (TIERS_BYGG ? etter : for_))
}

/** Erstatter @@NIVA@@, {{PRIS}}, {{PRIS_HTML}} og {{PRIS_VARSEL}} i markdown/frontmatter. */
function pris(str) {
  return niva(str)
    // marked pakker en placeholder på egen linje inn i <p>. Varselet er selv
    // et blokkelement, så vi spiser den wrapperen for å unngå nøstede <p>.
    .replaceAll('<p>{{PRIS_VARSEL}}</p>', PRIS_VARSEL_HTML)
    .replaceAll('{{PRIS_VARSEL}}', PRIS_VARSEL_HTML)
    .replaceAll('{{PRIS_HTML}}', `<span class="dl-pris">${PRIS}</span>`)
    .replaceAll('{{PRIS}}', String(PRIS))
    .replaceAll('{{ANTALL_A1A3}}', String(ANTALL.A1_A3))
    .replaceAll('{{ANTALL_A2}}', String(ANTALL.A2))
    .replaceAll('{{ANTALL_STS}}', String(ANTALL.A2_STS))
    .replaceAll('{{ANTALL}}', String(ANTALL.total)) // totalen med STS fra lanseringen 6.10.2026, se vite.config.js
}

// Selvkorrigerende prisskifte for allerede utrullede statiske sider.
// ---- Antall spørsmål -------------------------------------------------------
// Én kilde: src/lib/antall.json. Holdes oppdatert av Max
// (~/Projects/MacMiniHub/scripts/dronelappen-antall.py, daglig), som teller i
// Supabase og committer fila når tallet endrer seg. Commit -> Vercel-bygg -> nytt
// tall på alle statiske sider. Kopieres også til public/antall.json, som
// Droneavisa leser via shortcoden [dronelappen_antall].
const ANTALL = JSON.parse(readFileSync(join(ROOT, 'src', 'lib', 'antall.json'), 'utf8'))
writeFileSync(join(PUBLIC, 'antall.json'), JSON.stringify(ANTALL, null, 2) + '\n')

const PRIS_SCRIPT = `<script>(function(){var T=Date.parse('${PRICE_INCREASE_AT}');if(Date.now()>=T){var n=document.querySelectorAll('.dl-pris');for(var i=0;i<n.length;i++)n[i].textContent='${PRICE_AFTER}';}var S=Date.parse('${STS_TIER_AT}');if(Date.now()<S)return;var v=document.querySelectorAll('.dl-prisvarsel');for(var j=0;j<v.length;j++)v[j].parentNode.removeChild(v[j]);})();</script>`
// --------------------------------------------------------------------------

const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

function parseFrontmatter(raw, file) {
  const m = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/)
  if (!m) throw new Error(`Mangler frontmatter: ${file}`)
  const meta = {}
  for (const line of m[1].split('\n')) {
    const i = line.indexOf(':')
    if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim()
  }
  for (const k of ['title', 'description', 'h1'])
    if (!meta[k]) throw new Error(`Mangler "${k}" i ${file}`)
  meta.slug = meta.slug || basename(file, '.md')
  return { meta, body: m[2] }
}

// Trekk ut FAQ (### spørsmål + svar) fra seksjonen under "## Ofte stilte spørsmål"/"## FAQ"
function extractFaq(body) {
  const lines = body.split('\n')
  let inFaq = false
  const faqs = []
  let cur = null
  for (const line of lines) {
    const h2 = line.match(/^##\s+(.*)$/)
    if (h2 && !line.startsWith('###')) {
      const t = h2[1].toLowerCase()
      inFaq = t.includes('ofte stilte') || t.includes('faq') || t.includes('spørsmål og svar')
      if (cur) { faqs.push(cur); cur = null }
      continue
    }
    if (!inFaq) continue
    const h3 = line.match(/^###\s+(.*)$/)
    if (h3) {
      if (cur) faqs.push(cur)
      cur = { q: h3[1].trim(), a: '' }
    } else if (cur && line.trim()) {
      cur.a += (cur.a ? ' ' : '') + line.trim()
    }
  }
  if (cur) faqs.push(cur)
  // strip enkel markdown fra svarene
  return faqs
    .filter((f) => f.q && f.a)
    // Plassholderne erstattes FØR markdown-strippingen (08.10.2026): strippingen
    // fjerner understreker, så {{ANTALL_A1A3}} ble til {{ANTALLA1A3}} og sto
    // uerstattet i FAQ-skjemaet på /pris/ og /droneeksamen-oving/. {{PRIS_HTML}}
    // blir rent tall her, siden JSON-LD skal være ren tekst.
    .map((f) => ({ q: pris(f.q), a: pris(f.a.replaceAll('{{PRIS_HTML}}', '{{PRIS}}')).replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[*_`]/g, '').trim() }))
}

const CSS = `
  :root{--navy:#083554;--navy-dark:#0a1628;--gold:#E89F1E;--gold-text:#7A4F05;
    --cream:#F4E8CA;--bg:#fafbfc;--body:#3d4f63;--muted:#5a6a7e}
  *{box-sizing:border-box}
  body{margin:0;font-family:"Barlow",system-ui,-apple-system,sans-serif;
    background:var(--bg);color:var(--body);line-height:1.65;font-size:1.0625rem}
  a{color:var(--navy)}
  header.site{background:var(--navy-dark);padding:.85rem 1.25rem;display:flex;
    align-items:center;justify-content:space-between;gap:1rem}
  header.site .wordmark{color:#fff;font-weight:700;font-size:1.2rem;text-decoration:none;letter-spacing:.01em}
  header.site .wordmark span{color:var(--gold)}
  header.site .cta{background:var(--gold);color:var(--navy-dark);font-weight:600;
    text-decoration:none;padding:.45rem .9rem;border-radius:.5rem;font-size:.95rem;white-space:nowrap}
  main{max-width:680px;margin:0 auto;padding:2rem 1.25rem 3rem}
  h1{font-size:2rem;line-height:1.2;color:var(--navy);margin:.25rem 0 .75rem}
  h2{font-size:1.4rem;color:var(--navy);margin-top:2.25rem}
  h3{font-size:1.12rem;color:var(--navy);margin-bottom:.25rem}
  .lede{font-size:1.15rem;color:var(--navy);font-weight:500;margin:0 0 1.5rem}
  table{border-collapse:collapse;width:100%;font-size:.95rem;margin:1rem 0}
  th,td{border:1px solid #dde4ea;padding:.5rem .7rem;text-align:left}
  th{background:var(--cream);color:var(--navy)}
  .faktaboks{background:#fff;border:1px solid #e3e9ef;border-left:4px solid var(--gold);
    border-radius:0 .5rem .5rem 0;padding:1rem 1.25rem;margin:1.5rem 0}
  .sitat{background:#fff;border:1px solid #e3e9ef;border-radius:.5rem;
    padding:1.1rem 1.25rem;margin:1.5rem 0}
  .sitat blockquote{margin:0;font-family:"Lora",Georgia,serif;font-style:italic;
    color:var(--navy);font-size:1.05rem;line-height:1.55}
  .sitat figcaption{margin-top:.55rem;font-size:.9rem;color:var(--muted)}
  .faktaboks h3{margin:.1rem 0 .5rem}
  .faktaboks ul{margin:.25rem 0;padding-left:1.15rem}
  .cta-topp{display:flex;gap:.6rem;flex-wrap:wrap;align-items:center;margin:0 0 1.75rem}
  .cta-topp a.btn{display:inline-block;background:var(--gold);color:var(--navy-dark);font-weight:700;
    text-decoration:none;padding:.65rem 1.2rem;border-radius:.5rem}
  .cta-topp a.btn.secondary{background:#fff;color:var(--navy);border:1px solid #cfd8e1}
  .cta-topp small{flex-basis:100%;color:var(--muted);font-size:.88rem}
  .cta-box{background:var(--navy);border-radius:.75rem;padding:1.5rem;margin:2rem 0;color:#e8eef4}
  .cta-box h2{color:#fff;margin:0 0 .35rem;font-size:1.25rem}
  .cta-box p{margin:.25rem 0 .75rem}
  .cta-box a.btn{display:inline-block;background:var(--gold);color:var(--navy-dark);
    font-weight:700;text-decoration:none;padding:.6rem 1.2rem;border-radius:.5rem;margin:.35rem .5rem .1rem 0}
  .cta-box a.btn.secondary{background:transparent;color:#fff;border:1px solid rgba(255,255,255,.5)}
  details{border-bottom:1px solid #e3e9ef;padding:.6rem 0}
  summary{cursor:pointer;font-weight:600;color:var(--navy)}
  footer.site{border-top:1px solid #e3e9ef;margin-top:2rem;padding:1.5rem 1.25rem;
    text-align:center;font-size:.85rem;color:var(--muted)}
  footer.site .sitenav{margin:0 0 .6rem;font-weight:600}
  footer.site .sitenav a{color:var(--navy);text-decoration:none}
  footer.site .sitenav a:hover{text-decoration:underline}
`

const FONTS = `<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Barlow:wght@400;500;600;700&family=Lora:ital@1&display=swap" rel="stylesheet">`

// Statisk sidenavigasjon i bunnteksten. Landingssidene og bloggen er statisk HTML,
// og appens React-footer (src/components/Footer.jsx) rendres bare med JavaScript.
// Uten disse lenkene har /droneeksamen-oving/, /pris/ og /dronesertifikat-a2/
// ingen href-innlenker for crawlere som ikke kjoerer JS (Ahrefs 17.09.2026).
const SITENAV = `<p class="sitenav"><a href="/droneeksamen-oving/">Øv til droneeksamen</a> ·
  <a href="/dronesertifikat-a2/">A2-sertifikat</a> · <a href="/sts-eksamen/">STS-eksamen</a> ·
  <a href="/a1-a3-gratis/">A1/A3 gratis</a> ·
  <a href="/pris/">Pris</a> · <a href="/blogg/">Blogg</a></p>`

const CONSENT = `<script>
(function(){
var KEY='dl-cookie-consent';var PIXEL_ID='1025209573360224';
function loadPixel(){if(window.__dlPixel)return;window.__dlPixel=true;!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init',PIXEL_ID);fbq('track','PageView');}
window.dlVisSamtykke=function(){if(!document.getElementById('dl-accept'))showBanner();};document.addEventListener('click',function(e){var a=e.target&&e.target.closest&&e.target.closest('[data-samtykke]');if(a){e.preventDefault();window.dlVisSamtykke();}});
var choice=null;try{choice=localStorage.getItem(KEY);}catch(e){}
if(choice==='accepted'){loadPixel();return;}
if(choice==='declined'){return;}
function save(v){try{localStorage.setItem(KEY,v);}catch(e){}}
function showBanner(){var bar=document.createElement('div');bar.setAttribute('role','dialog');bar.setAttribute('aria-label','Samtykke til informasjonskapsler');bar.style.cssText='position:fixed;left:0;right:0;bottom:0;z-index:9999;background:#083554;color:#e7edf2;padding:14px 18px;font-family:Barlow,Inter,-apple-system,Segoe UI,Roboto,sans-serif;font-size:13.5px;line-height:1.5;box-shadow:0 -2px 14px rgba(0,0,0,0.25);';bar.innerHTML='<div style="max-width:760px;margin:0 auto;display:flex;flex-wrap:wrap;align-items:center;gap:12px;justify-content:space-between;"><span style="flex:1;min-width:240px;">Vi bruker nødvendige informasjonskapsler. Vi vil også bruke Meta-pixel til markedsføring og statistikk. <a href="https://dronelappen.app/personvern" style="color:#E89F1E;text-decoration:underline;">Les mer</a>.</span><span style="display:flex;gap:8px;flex-shrink:0;"><button id="dl-decline" type="button" style="background:transparent;color:#c3d0db;border:1px solid rgba(255,255,255,0.35);border-radius:7px;padding:8px 14px;font:inherit;cursor:pointer;">Bare nødvendige</button><button id="dl-accept" type="button" style="background:#E89F1E;color:#083554;border:none;border-radius:7px;padding:8px 16px;font:inherit;font-weight:600;cursor:pointer;">Godta alle</button></span></div>';document.body.appendChild(bar);document.getElementById('dl-accept').onclick=function(){save('accepted');loadPixel();bar.remove();};document.getElementById('dl-decline').onclick=function(){save('declined');bar.remove();};}
if(document.readyState==='loading'){document.addEventListener('DOMContentLoaded',showBanner);}else{showBanner();}
})();
</script>`

// side_last (migrasjon 029–031, 11.11.2026): én rad i visit_events når en
// annonselandingsside lastes med utm_source. Uten dette ser vi bare dem som
// klikker seg videre inn i appen (Ads viste 69 klikk, visit_events 23 brukere).
// Organiske besøk logges ikke. Ingen bruker-ID, ingen klikk-ID, ingenting
// lagres på enheten. Nøkkelen er den åpne anon-nøkkelen appen allerede bruker.
// Stiene må også stå i hvitelista i public.log_side_last.
const SIDE_LAST_SLUGS = new Set(['dronesertifikat-a2', 'droneeksamen-oving'])
function lesEnv(navn) {
  if (process.env[navn]) return process.env[navn]
  try {
    const m = readFileSync(join(ROOT, '.env'), 'utf8').match(new RegExp('^' + navn + '=["\']?([^"\'\\s]+)', 'm'))
    return m ? m[1] : ''
  } catch { return '' }
}
// Vercel-variablene har linjeskift til slutt (sett 11.11.2026): uten trim ble
// nøkkelen brutt over to linjer og skriptet en syntaksfeil. Verdier med andre
// tegn enn de ventede gir heller ingen logglinje enn et ødelagt skript.
const ren = (v) => (/^[A-Za-z0-9._:\/-]+$/.test(v) ? v : '')
const SB_URL = ren(lesEnv('VITE_SUPABASE_URL').trim().replace(/\/$/, ''))
const SB_ANON = ren(lesEnv('VITE_SUPABASE_ANON_KEY').trim())
function sideLastScript(slug) {
  if (!SIDE_LAST_SLUGS.has(slug)) return ''
  if (!SB_URL || !SB_ANON) {
    console.warn(`side_last: mangler VITE_SUPABASE_URL/ANON_KEY, /${slug}/ bygges uten logglinje`)
    return ''
  }
  return `<script>
(function(){
  try {
    var sp = new URLSearchParams(window.location.search);
    if (!sp.get('utm_source')) return;
    if (navigator.webdriver === true) return;
    if (/bot|crawl|spider|slurp|adsbot|mediapartners|google-inspectiontool|lighthouse|headlesschrome|bingpreview|facebookexternalhit/i.test(navigator.userAgent || '')) return;
    var nav = (performance.getEntriesByType && performance.getEntriesByType('navigation')[0]) || null;
    if (nav && (nav.type === 'reload' || nav.type === 'back_forward')) return;
    var rad = { p_path: '/${slug}/' };
    ['utm_source','utm_medium','utm_campaign','utm_content','utm_term'].forEach(function(k){
      var v = sp.get(k); if (v) rad['p_' + k] = v;
    });
    var K = '${SB_ANON}';
    fetch('${SB_URL}/rest/v1/rpc/log_side_last', {
      method: 'POST', keepalive: true,
      headers: { 'Content-Type': 'application/json', 'apikey': K, 'Authorization': 'Bearer ' + K },
      body: JSON.stringify(rad)
    }).catch(function(){});
  } catch (e) {}
})();
</script>
`
}

function page({ title, description, canonical, h1, bodyHtml, jsonld, slug }) {
  return `<!doctype html>
<html lang="nb">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${canonical}">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<meta name="theme-color" content="#0a1628">
<meta property="og:type" content="website">
<meta property="og:site_name" content="DroneLappen">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${canonical}">
<meta property="og:locale" content="nb_NO">
<meta property="og:image" content="https://dronelappen.app/og-image.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:image" content="https://dronelappen.app/og-image.png">
<meta name="twitter:card" content="summary_large_image">
${FONTS}
<style>${CSS}</style>
<script type="application/ld+json">${JSON.stringify(jsonld)}</script>
${CONSENT}
</head>
<body>
<header class="site">
  <a class="wordmark" href="/">Drone<span>Lappen</span></a>
  <a class="cta" href="/">Ta quizen →</a>
</header>
<main>
<h1>${esc(h1)}</h1>
${bodyHtml}
</main>
<footer class="site">
  ${SITENAV}
  <p class="sitenav"><a href="/personvern">Personvern</a> · <a href="#" data-samtykke>Informasjonskapsler</a></p>
  <p>© ${new Date().getFullYear()} DroneLappen ·
  Et søsterprosjekt av <a href="https://droneavisa.no" rel="noopener">Droneavisa.no</a></p>
  <p class="sitenav">Skal du ta førerkort for bil? Øv til teoriprøven med <a href="https://teoripiloten.no/?utm_source=dronelappen&amp;utm_medium=referral&amp;utm_campaign=bunntekst" rel="noopener">Teoripiloten</a></p>
</footer>
${PRIS_SCRIPT}
${sideLastScript(slug)}</body>
</html>`
}

// ── Bygg ──────────────────────────────────────────────────────────
const files = readdirSync(CONTENT).filter((f) => f.endsWith('.md'))
const built = []
for (const f of files) {
  const { meta, body: raaBody } = parseFrontmatter(readFileSync(join(CONTENT, f), 'utf8'), f)
  // Nivåvalget tas før markdown-tolkingen, så den aldri ser selve plassholderen.
  const body = niva(raaBody)
  const url = `${SITE}/${meta.slug}/`
  const faqs = extractFaq(body)
  const jsonld = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebPage',
        name: pris(meta.title),
        description: pris(meta.description),
        url,
        inLanguage: 'nb',
        isPartOf: { '@type': 'WebSite', name: 'DroneLappen', url: SITE },
      },
      ...(faqs.length
        ? [{
            '@type': 'FAQPage',
            mainEntity: faqs.map((q) => ({
              '@type': 'Question',
              name: pris(q.q),
              acceptedAnswer: { '@type': 'Answer', text: pris(q.a) },
            })),
          }]
        : []),
    ],
  }
  const bodyHtml = pris(marked.parse(body))
  mkdirSync(join(PUBLIC, meta.slug), { recursive: true })
  writeFileSync(join(PUBLIC, meta.slug, 'index.html'), page({
    title: pris(meta.title), description: pris(meta.description), canonical: url,
    h1: pris(meta.h1), bodyHtml, jsonld, slug: meta.slug,
  }))
  built.push({ slug: meta.slug, faqs: faqs.length })
}

// Kjøpssidene /a2/ og /sts/ (annonsenes landingssider). Kilden ligger i
// content/kjopssider/ fra 26.11.2026 og skrives til public/ her, så prisnivået
// følger datoen som resten. Før det var public/a2 og public/sts håndskrevne.
const KJOP = join(ROOT, 'content', 'kjopssider')
for (const slug of ['a2', 'sts']) {
  const html = pris(readFileSync(join(KJOP, `${slug}.html`), 'utf8'))
  if (html.includes('{{') || html.includes('@@NIVA')) throw new Error(`Uerstattet plassholder i kjopssider/${slug}.html`)
  mkdirSync(join(PUBLIC, slug), { recursive: true })
  writeFileSync(join(PUBLIC, slug, 'index.html'), html)
}

// llms.txt: prislinja følger nivåene. Idempotent.
{
  const p = join(PUBLIC, 'llms.txt')
  const gammel = '- Full tilgang koster 349 kr, et engangsbeløp for 12 måneder, uten abonnement.'
  const ny = `- A2 koster ${PRIS} kr og A2 + STS koster ${PRICE_FULL_AFTER} kr. Begge er engangsbeløp for 12 måneder, uten abonnement. Har du A2, kan du legge til STS for ${PRICE_STS_UPGRADE} kr.`
  const t = readFileSync(p, 'utf8')
  if (TIERS_BYGG && t.includes(gammel)) writeFileSync(p, t.replace(gammel, ny))
}

// Root-sitemap: alltid "/" + landingssidene (deterministisk, ingen volatil lastmod)
const smUrls = [
  `  <url><loc>${SITE}/</loc><changefreq>weekly</changefreq><priority>1.0</priority></url>`,
  ...built
    .map((b) => b.slug)
    .sort()
    .map((s) => `  <url><loc>${SITE}/${s}/</loc><changefreq>monthly</changefreq><priority>0.9</priority></url>`),
].join('\n')
writeFileSync(
  join(PUBLIC, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${smUrls}\n</urlset>\n`
)

console.log(`Bygget ${built.length} landingsside(r): ${built.map((b) => `/${b.slug}/ (${b.faqs} FAQ)`).join(', ')} + oppdatert public/sitemap.xml`)
