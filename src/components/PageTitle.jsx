import { useEffect } from 'react'
import { useLocation, matchPath } from 'react-router-dom'

// Rutetitler for fanen, historikken og bokmerker. Appen er en SPA, så uten dette
// viser alle ruter tittelen fra index.html (oppdaget på /kontakt 18.10.2026).
// Forsiden beholder index.html-tittelen (den har antall spørsmål fra bygget).
const BASE = 'DroneLappen'
const EXAM_NAMES = { A1_A3: 'A1/A3', A2: 'A2', A2_STS: 'STS' }

const STATIC = {
  '/kontakt': 'Kontakt',
  '/personvern': 'Personvern',
  '/vilkar': 'Vilkår',
  '/login': 'Logg inn',
  '/sett-passord': 'Sett passord',
  '/min-side': 'Min side',
  '/results': 'Resultat',
  '/a2-ovingsplan': 'A2-øvingsplan',
  '/bestilt': 'Takk for bestillingen',
  '/bestatt': 'Gratulerer med bestått',
  '/auth/callback': 'Logger inn',
}

// Sider som skal indekseres med egen adresse. index.html har canonical til
// forsiden, så uten dette peker /vilkar, /personvern og /kontakt til forsiden
// (Frode 29.11.2026). App-rutene får noindex via X-Robots-Tag i vercel.json.
const OWN_CANONICAL = new Set(['/kontakt', '/personvern', '/vilkar'])
const ORIGIN = 'https://dronelappen.app'

const DYNAMIC = [
  ['/exam/:examType', (n) => `Eksamen ${n}`],
  ['/quiz/:examType', (n) => `Prøveeksamen ${n}`],
  ['/practice/:examType', (n) => `Øving ${n}`],
  ['/rapid/:examType', (n) => `Lynrunde ${n}`],
]

export function titleFor(pathname) {
  if (STATIC[pathname]) return `${STATIC[pathname]} · ${BASE}`
  for (const [pattern, fn] of DYNAMIC) {
    const m = matchPath(pattern, pathname)
    if (m) return `${fn(EXAM_NAMES[m.params.examType] || m.params.examType)} · ${BASE}`
  }
  return null
}

export default function PageTitle() {
  const { pathname } = useLocation()
  useEffect(() => {
    const original = document.title
    const t = titleFor(pathname)
    if (t) document.title = t
    const link = document.querySelector('link[rel="canonical"]')
    const originalHref = link ? link.getAttribute('href') : null
    if (link && OWN_CANONICAL.has(pathname)) link.setAttribute('href', ORIGIN + pathname)
    return () => {
      document.title = original
      if (link && originalHref) link.setAttribute('href', originalHref)
    }
  }, [pathname])
  return null
}
