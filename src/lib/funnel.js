// Serverside trakt-logging (03.08.2026, gjort pålitelig 05.08.2026).
//
// HVORFOR: betalingsmuren fyrte bare fbq('InitiateCheckout'). Den er
// samtykke-gatet — rundt 39 % godtar — og tallet kan uansett ikke spørres per
// bruker. Da vi 3/8 fant at 23 ikke-betalende hadde brukt opp gratis-poolen på
// én uke, fantes det ingen måte å svare på om de i det hele tatt SÅ muren.
// Uten det tallet kan man ikke skille «de så tilbudet og sa nei» fra «de traff
// aldri et tilbud», og det er to helt forskjellige problemer.
//
// FEIL RETTET 05.08.2026 — samme felle som er dokumentert i create-checkout:
// første versjon gjorde getUser() (nettverkskall) og DERETTER insert, mens
// handleBuy redirecter til Stripe rett etterpå. Siden rakk aldri å sende, så
// paywall_buy_click sto på null i to døgn mens Stripe viste påbegynte kjøp i
// samme periode. Vi holdt på å konkludere med at betalingsmuren var død.
// Nå: getSession() leser fra lokal lagring uten nettverkskall, og logFunnel
// returnerer et løfte kalleren kan vente på før den navigerer bort.
//
// Designvalg:
// - Feil svelges fortsatt. Logging skal ALDRI velte kjøpsflyten.
// - Ingen persondata utover user_id, som allerede finnes i user_progress.
// - Kanal legges ved fra 13.08.2026 (se getFunnelAttribution i attribution.js).
//   Uten den kunne Supabase bare svare HVOR i produktet et salg skjedde, ikke
//   hvor trafikken kom fra.
// - Anonyme sesjoner teller også: AuthContext gir hver besøkende en anonym
//   Supabase-bruker, så user_id finnes selv for dem som aldri har logget inn.

import { supabase } from './supabase'
import { getFunnelAttribution } from './attribution.js'

export const PAYWALL_VIEW = 'paywall_view'
export const PAYWALL_BUY_CLICK = 'paywall_buy_click'
export const PAYWALL_EXIT = 'paywall_exit'
// Kjøpsknappen i quiz-headeren (QuizLayout). Egen hendelse fordi den treffer
// et helt annet publikum enn betalingsmuren: folk som kjøper UNDERVEIS eller
// uten å svare i det hele tatt. 8 av 23 betalende gjorde nettopp det.
export const QUIZ_BUY_CLICK = 'quiz_buy_click'
// Forsidens dobbeltvalg. Med denne har alle tre kjøpsinngangene hver sin
// hendelse, og vi kan endelig se hvilken av dem folk faktisk bruker.
export const HOME_BUY_CLICK = 'home_buy_click'
// «Nei takk»-utveien på /a2-ovingsplan (06.09.2026). Siden hadde ingen vei
// videre uten e-post: sa du nei, var du ute, og klikket vi hadde betalt for
// ble et bounce. Egen hendelse fordi den svarer på et spørsmål vi ellers ikke
// kan stille - hvor mange velger produktet fremfor muren? Blir andelen høy,
// var muren en brems, ikke en filtrering.
export const LEAD_SKIP = 'lead_skip'
// Kjøpsknappen i UpgradePrompt (ExamSelect og Results), lagt til 08.10.2026.
// Første salg etter STS-lanseringen (7/10) gikk trolig via denne knappen og
// fikk null rader i funnel_events, så sale_attribution sa «unknown». Krever at
// funnel_events_event_check tillater verdien (migrasjon 021); til da avvises
// innsettingen og logFunnel svelger feilen, så kjøpet påvirkes ikke.
export const UPGRADE_BUY_CLICK = 'upgrade_buy_click'
// Muren ga 10 ekstra A2-spørsmål mot e-post (14.10.2026, Frode 05.10). Logges
// én gang når newsletter-signup svarer bonus: true. Verdien er tillatt i
// funnel_events_event_check fra migrasjon 023. Teller sammen med paywall_view:
// hvor mange av dem som så muren tok tilbudet.
export const LEAD_BONUS_GRANTED = 'lead_bonus_granted'
// 15.10.2026: ?betalt=ok traff appen, dvs. kunden kom tilbake fra Stripe.
// Mangler denne etter et salg, kom kunden aldri tilbake (fanen husker da
// «free» til neste oppfrisk; derfor leser muren tilgangen på nytt). Krever
// migrasjon 024 i funnel_events-constrainten før den kan logges.
export const PAYMENT_RETURN = 'payment_return'
// 16.10.2026: dialogen før Stripe («steg 1 av 2», 13/10) er fjernet samme dag;
// kjøp går rett til Stripe. checkout_email_cancel finnes bare som historiske
// rader fra testen 16/10. I stedet logges retur på cancel_url
// (?betalt=avbrutt) og svaret i påminnelses-dialogen som vises der. Krever
// migrasjon 026. Vurderes 1.11.2026: hvor mange kommer tilbake uten å betale,
// og hvor mange av dem vil ha påminnelsen.
export const CHECKOUT_CANCEL_RETURN = 'checkout_cancel_return'
// checkout_remind_yes/no finnes bare som historiske rader: dialogen ble
// fjernet 2.12.2026 (8 returer siden 16.10, 0 ja).

// Hvor lenge en kaller maks skal vente før den navigerer bort. En tapt
// logglinje er billigere enn et tapt kjøp, så taket er lavt med vilje.
const MAX_WAIT_MS = 800

export function logFunnel(event, { examType = null, answered = null } = {}) {
  const work = (async () => {
    try {
      const { data } = await supabase.auth.getSession()
      const uid = data?.session?.user?.id
      if (!uid) return
      await supabase
        .from('funnel_events')
        .insert({
          user_id: uid,
          event,
          exam_type: examType,
          answered,
          // Kanal (first touch) fra localStorage - ingen nettverkskall, så
          // dette koster ikke millisekunder foran en Stripe-redirect.
          ...getFunnelAttribution(),
        })
    } catch {
      /* logging skal aldri velte flyten */
    }
  })()

  // Kallere som ikke bryr seg kan ignorere returverdien; de som er i ferd med
  // å forlate siden gjør `await logFunnel(...)` og får uansett kontrollen
  // tilbake innen MAX_WAIT_MS.
  return Promise.race([
    work,
    new Promise((resolve) => { setTimeout(resolve, MAX_WAIT_MS) }),
  ])
}
