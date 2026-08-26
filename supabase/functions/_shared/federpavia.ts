// ⚠️ TIER 2 (fonte dati locale) — Vigevano.city usa l'API JSON di Federfarma Pavia per i
// turni delle farmacie; OGNI PROVINCIA ha il suo sistema (spesso la Federfarma provinciale,
// a volte l'ATS o un portale regionale): sostituisci BASE e il parsing con l'equivalente
// della tua provincia. Vedi docs/ADATTARE.md
//
// Fonte reale di Vigevano.city: Federfarma Pavia, endpoint tipo
//   GET .../Actions/PharmaciesOnDuty/{yyyyMMdd}
// Ritorna in JSON le farmacie di servizio in TUTTA la provincia per quel giorno.
// Noi filtriamo il comune target (ed eventuali comuni vicini). Funziona anche per date future,
// quindi possiamo pre-caricare una finestra di giorni e aggiornarla ogni N giorni via cron.
//
// Scelta rispetto al "Google Calendar" embeddato sul sito di una singola farmacia: quello
// è un widget di terze parti con l'id calendario nascosto lato client e legato a UNA
// farmacia → fragile. La fonte ufficiale provinciale con API è più robusta.
//
// Modulo runtime-agnostic: ricevi `fetch` dal chiamante (Node test o Edge Function Deno).

/** Record grezzo dall'API Federfarma Pavia. */
export interface FederpaviaRecord {
  recid: number;
  idfarmacia: number;
  ragsoc: string;       // ragione sociale (nome farmacia)
  via: string;          // indirizzo
  cap: string;
  localita: string;     // comune (MAIUSCOLO), es. "ESEMPIOPOLI"
  prov: string;         // "PV"
  tel: string;
  tipo: string;         // es. "A"
  modo: string;         // orario, es. "dalle 8:30 fino alle 8:30 del giorno dopo"
  latitude: number;
  longitude: number;
}

/** Farmacia di turno normalizzata per la UI / il DB. */
export interface FarmaciaTurno {
  data: string;         // ISO "YYYY-MM-DD"
  nome: string;         // ragsoc ripulita
  indirizzo: string;
  cap: string;
  localita: string;     // Title Case, es. "Esempiopoli"
  telefono: string;
  orario: string;       // modo
  lat: number;
  lng: number;
}

// ⚠️ PLACEHOLDER: endpoint del sistema turni della TUA provincia (vedi commento in testa).
const BASE = 'https://turni.example.com/Actions/PharmaciesOnDuty';

/** "YYYY-MM-DD" -> "yyyyMMdd" per l'API. */
export function toApiDate(iso: string): string {
  return iso.replaceAll('-', '');
}

/** "yyyyMMdd" -> "YYYY-MM-DD". */
export function fromApiDate(yyyymmdd: string): string {
  return `${yyyymmdd.slice(0, 4)}-${yyyymmdd.slice(4, 6)}-${yyyymmdd.slice(6, 8)}`;
}

function titleCase(s: string): string {
  return s.toLowerCase().replace(/\b[a-zà-ù]/g, (c) => c.toUpperCase());
}

function clean(s: string): string {
  return (s ?? '').replace(/\s+/g, ' ').trim();
}

/**
 * Scarica le farmacie di turno per una data ISO e ritorna solo quelle dei comuni richiesti.
 * @param comuni elenco di nomi comune in MAIUSCOLO (default solo il comune target).
 */
export async function fetchTurni(
  isoDate: string,
  fetchImpl: typeof fetch,
  comuni: readonly string[] = ['ESEMPIOPOLI'],
): Promise<FarmaciaTurno[]> {
  const res = await fetchImpl(`${BASE}/${toApiDate(isoDate)}`, {
    headers: { Accept: 'application/json', 'User-Agent': 'esempiopoli.city' },
  });
  if (!res.ok) throw new Error(`Federpavia ${isoDate}: HTTP ${res.status}`);
  const raw = (await res.json()) as FederpaviaRecord[];
  const want = new Set(comuni.map((c) => c.toUpperCase()));

  return raw
    .filter((r) => want.has((r.localita ?? '').toUpperCase()))
    .map((r) => ({
      data: isoDate,
      nome: titleCase(clean(r.ragsoc)),
      indirizzo: titleCase(clean(r.via)),
      cap: clean(r.cap),
      localita: titleCase(clean(r.localita)),
      telefono: clean(r.tel),
      orario: clean(r.modo),
      lat: r.latitude,
      lng: r.longitude,
    }));
}

/** Genera N date ISO consecutive a partire da `startIso` (incluso). */
export function nextDates(startIso: string, days: number): string[] {
  const out: string[] = [];
  const d = new Date(`${startIso}T12:00:00Z`); // mezzogiorno: evita scivolamenti DST
  for (let i = 0; i < days; i++) {
    out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

/**
 * Pre-carica una finestra di `days` giorni da `startIso`. Ritorna una farmacia per giorno
 * (la prima del comune target). Pensata per il cron che aggiorna ogni 3-4 giorni.
 */
export async function fetchWindow(
  startIso: string,
  days: number,
  fetchImpl: typeof fetch,
  comuni: readonly string[] = ['ESEMPIOPOLI'],
): Promise<FarmaciaTurno[]> {
  const out: FarmaciaTurno[] = [];
  for (const iso of nextDates(startIso, days)) {
    try {
      const turni = await fetchTurni(iso, fetchImpl, comuni);
      out.push(...turni);
    } catch {
      // un giorno mancante non deve bloccare l'intera finestra
    }
  }
  return out;
}
