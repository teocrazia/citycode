// Traffico in città (migration 0079).
//
// Gli incidenti TomTom arrivano già tutti con la lettura del riquadro delle tratte: qui si
// tengono quelli DENTRO il confine comunale di Esempiopoli (incidenti, chiusure, lavori, pericoli),
// si salvano in `traffico_citta` e, per ogni incidente nuovo, parte l'avviso Telegram con il
// bottone «Posta su Facebook» del bot traffico. Nessuna chiamata TomTom in più.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

type Supa = ReturnType<typeof createClient>;
type Punto = [number, number];

/** Incidente come lo restituisce `tuttiIncidenti`, con i campi in più chiesti a TomTom. */
export interface IncidenteCitta {
  punto: Punto;
  testo: string | null;
  da: string | null;
  a: string | null;
  id?: string | null;
  categoria?: number | null;
  geometria?: Punto[] | null;
  inizio?: string | null;
  fine?: string | null;
  ritardo?: number | null;
  lunghezza?: number | null;
  magnitudo?: number | null;
  strada?: string | null;
}

// Confine comunale: poligono [lat,lng] del tuo comune (vedi il commento sotto).
// Esclude Gambolò, Cilavegna, Parona e gli altri comuni che un rettangolo includerebbe.
// ⚠️ PLACEHOLDER: qui va il confine del TUO comune, in [lat,lng].
// Come ottenerlo: cerca il comune su OpenStreetMap, apri la sua "relation", esporta il poligono
// e semplificalo a 50-80 vertici (https://mapshaper.org va benissimo). Vedi docs/ADATTARE.md.
export const CONFINE_COMUNE: Punto[] = [[45.0400,8.9400],[45.0400,9.0600],[44.9600,9.0600],[44.9600,8.9400],[45.0400,8.9400]];

/** Riquadro del comune [lngMin, latMin, lngMax, latMax]: il riquadro TomTom deve contenerlo. */
export const BBOX_COMUNE: [number, number, number, number] = [8.94, 44.96, 9.06, 45.04];

function dentroEsempiopoli([lat, lng]: Punto): boolean {
  let dentro = false;
  for (let i = 0, j = CONFINE_COMUNE.length - 1; i < CONFINE_COMUNE.length; j = i++) {
    const [yi, xi] = CONFINE_COMUNE[i];
    const [yj, xj] = CONFINE_COMUNE[j];
    if ((yi > lat) !== (yj > lat) && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) dentro = !dentro;
  }
  return dentro;
}

/** Un evento in città conta se lo tocca in un punto qualsiasi (una chiusura può iniziare fuori). */
function inCitta(inc: IncidenteCitta): boolean {
  if (dentroEsempiopoli(inc.punto)) return true;
  return (inc.geometria ?? []).some(dentroEsempiopoli);
}

// iconCategory TomTom → tipo mostrato in app. Code, nebbia, pioggia, ghiaccio e vento restano fuori:
// qui interessano gli eventi puntuali sulla viabilità.
function tipoDi(cat: number | null | undefined): "incidente" | "chiusura" | "lavori" | "pericolo" | null {
  switch (cat) {
    case 1: case 14: return "incidente";   // incidente, veicolo in avaria
    case 8: return "chiusura";
    case 7: case 9: return "lavori";       // corsia chiusa, cantiere
    case 3: case 11: return "pericolo";    // condizioni pericolose, allagamento
    default: return null;
  }
}

const mappa = (p: Punto) => `https://www.google.com/maps?q=${p[0].toFixed(5)},${p[1].toFixed(5)}`;

export async function aggiornaCitta(
  supa: Supa,
  incidenti: IncidenteCitta[],
  o: {
    localita: (lat: number, lng: number) => Promise<{ testo: string; preciso: boolean } | null>;
    tg: (method: string, payload: unknown) => Promise<void>;
    chat: string | undefined;
  },
): Promise<{ attivi: number; nuovi: number; conclusi: number; avvisi: number; inArchivio: number }> {
  const ora = new Date().toISOString();
  const eventi = incidenti
    .map((inc) => ({ inc, tipo: tipoDi(inc.categoria) }))
    .filter((e): e is { inc: IncidenteCitta; tipo: NonNullable<ReturnType<typeof tipoDi>> } =>
      e.tipo !== null && (e.inc.punto[0] !== 0 || e.inc.punto[1] !== 0) && inCitta(e.inc));

  const { data: esistentiRaw } = await supa.from("traffico_citta").select("id,attivo,lat,lng,luogo,preciso");
  const esistenti = new Map(((esistentiRaw ?? []) as any[]).map((r) => [r.id as string, r]));
  // Prima lettura in assoluto: gli eventi già in corso non sono "appena successi", niente avvisi.
  // Si guarda il segno lasciato dall'ultima lettura, non la tabella: dopo la pulizia settimanale
  // la tabella può essere vuota anche se il sistema gira da mesi.
  const { data: agg } = await supa.from("impostazioni").select("chiave").eq("chiave", "traffico_citta_agg").maybeSingle();
  const primaVolta = !agg;

  let nuovi = 0, avvisi = 0;
  const visti = new Set<string>();
  for (const { inc, tipo } of eventi) {
    const id = inc.id || `${inc.categoria}:${inc.punto[0].toFixed(4)},${inc.punto[1].toFixed(4)}`;
    if (visti.has(id)) continue;
    visti.add(id);
    const prec = esistenti.get(id);

    // Indirizzo solo per incidenti e chiusure, e solo quando il punto è nuovo: i lavori si
    // descrivono già bene con il tratto «da … a …», e Nominatim non va martellato.
    let luogo: string | null = prec?.luogo ?? null;
    let preciso: boolean | null = prec?.preciso ?? null;
    const stessoPunto = prec && prec.lat === inc.punto[0] && prec.lng === inc.punto[1];
    if ((tipo === "incidente" || tipo === "chiusura") && !stessoPunto) {
      const l = await o.localita(inc.punto[0], inc.punto[1]);
      luogo = l?.testo ?? null;
      preciso = l?.preciso ?? null;
    }

    const riga = {
      id, tipo, categoria: inc.categoria ?? null, descrizione: inc.testo, da: inc.da, a: inc.a,
      strada: inc.strada ?? null, lat: inc.punto[0], lng: inc.punto[1], geometria: inc.geometria ?? null,
      ritardo_s: inc.ritardo ?? null, lunghezza_m: inc.lunghezza ?? null, magnitudo: inc.magnitudo ?? null,
      inizio: inc.inizio ?? null, fine_prevista: inc.fine ?? null, luogo, preciso,
      attivo: true, visto_ultima: ora, terminato_at: null,
    };
    const eraAttivo = prec?.attivo === true;
    await supa.from("traffico_citta").upsert(prec ? riga : { ...riga, visto_dal: ora });

    if (!eraAttivo) nuovi++;
    // Avviso Telegram SOLO per gli incidenti appena comparsi. Stessa forma degli avvisi delle
    // tratte: il bot traffico ricava il post Facebook da queste righe (⚠️ 📍 ↔️ 🗺️).
    if (!prec && !primaVolta && tipo === "incidente" && o.chat) {
      const dove = luogo ? `\n📍 ${preciso ? "" : "vicino a "}${luogo}` : "";
      const tratto = inc.da && inc.a ? `\n↔️ tra ${inc.da} e ${inc.a}` : inc.da ? `\n↔️ altezza ${inc.da}` : "";
      const via = luogo?.split(",")[0].replace(/\s+\d+\w*$/, "") ?? inc.strada ?? inc.da ?? null;
      await o.tg("sendMessage", {
        chat_id: o.chat,
        text: `🚦 Esempiopoli città\nEvento sulla viabilità:\n⚠️ ${inc.testo || "Incidente"}${via ? ` (${via})` : ""}${dove}${tratto}\n🗺️ ${mappa(inc.punto)}\n\nVuoi pubblicare un avviso su Facebook?`,
        reply_markup: { inline_keyboard: [[{ text: "📘 Posta su Facebook", callback_data: "fbtraffico:citta" }]] },
        disable_web_page_preview: true,
      });
      avvisi++;
    }
  }

  // Non più presenti in questa lettura (riuscita): conclusi.
  const conclusi = [...esistenti.values()].filter((r) => r.attivo && !visti.has(r.id)).map((r) => r.id as string);
  if (conclusi.length) {
    await supa.from("traffico_citta").update({ attivo: false, terminato_at: ora }).in("id", conclusi);
  }
  // Pulizia: i conclusi da più di 7 giorni non servono più.
  await supa.from("traffico_citta").delete().eq("attivo", false)
    .lt("terminato_at", new Date(Date.now() - 7 * 86400_000).toISOString());
  await supa.from("impostazioni").upsert({ chiave: "traffico_citta_agg", valore: { okAt: ora } });

  // inArchivio = righe lette prima di aggiornare: se resta 0 con eventi in corso, la lettura non funziona
  return { attivi: visti.size, nuovi, conclusi: conclusi.length, avvisi, inArchivio: esistenti.size };
}
