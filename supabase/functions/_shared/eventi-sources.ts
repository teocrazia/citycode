// ⚠️ TIER 2 (fonte dati locale) — parser di fonti eventi specifiche della città: adatta
// i parser (e le fonti in eventi-fetch) all'equivalente della tua città. Vedi docs/ADATTARE.md
//
// Parser delle fonti Eventi (puro, runtime-agnostic: Node test + Deno Edge Function).
//
// MVP di Vigevano.city: portale eventi locale (RSS) + Comune (RSS) + Eventbrite (JSON-LD)
// + un'API E015 di eventi cittadini (XML strutturato).
// - Eventbrite espone gli eventi come JSON-LD (@type:Event) con date STRUTTURATE → parse diretto.
// - i feed RSS danno solo la data dell'ARTICOLO, non quella dell'evento: la data/luogo
//   dell'evento vanno estratti a valle (con Gemini, nell'Edge Function).

/** Evento grezzo normalizzato prima dell'upsert. */
export interface EventoGrezzo {
  titolo: string;
  descrizione: string | null;
  luogo: string | null;
  inizio: string | null; // ISO 8601 (o null se ignota)
  fine: string | null;
  fonte: string;
  url: string;
  imageUrl: string | null;
}

/** Voce grezza da un feed RSS. */
export interface RssItem {
  title: string;
  link: string;
  description: string;
  pubDate: string | null;
  image: string | null;
}

function decodeEntities(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&#8211;/g, "–")
    .replace(/&#8217;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tag(block: string, name: string): string | null {
  const m = block.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, "i"));
  return m ? decodeEntities(m[1]) : null;
}

/** Estrae le voci da un feed RSS 2.0 (regex-light, niente dipendenze). */
export function parseRssItems(xml: string): RssItem[] {
  const items: RssItem[] = [];
  const blocks = xml.match(/<item[\s\S]*?<\/item>/gi) ?? [];
  for (const b of blocks) {
    const title = tag(b, "title") ?? "";
    const link = tag(b, "link") ?? "";
    if (!title || !link) continue;
    // immagine: enclosure url, media:content, o prima <img> nel contenuto
    let image: string | null = null;
    const enc = b.match(/<(?:enclosure|media:content)[^>]*url=["']([^"']+)["']/i);
    if (enc) image = enc[1];
    if (!image) {
      const img = b.match(/<img[^>]*src=["']([^"']+)["']/i);
      if (img) image = img[1];
    }
    items.push({
      title,
      link,
      description: tag(b, "description") ?? "",
      pubDate: tag(b, "pubDate"),
      image,
    });
  }
  return items;
}

// ---- Eventbrite (JSON-LD) -------------------------------------------------

function collectEventNodes(node: unknown, out: any[]): void {
  if (Array.isArray(node)) {
    for (const n of node) collectEventNodes(n, out);
    return;
  }
  if (node && typeof node === "object") {
    const o = node as any;
    const t = o["@type"];
    const isEvent = t === "Event" || (Array.isArray(t) && t.includes("Event")) ||
      (typeof t === "string" && t.endsWith("Event"));
    if (isEvent && (o.name || o.url)) out.push(o);
    // ItemList / @graph / itemListElement annidati
    for (const k of ["@graph", "itemListElement", "item", "subEvents"]) {
      if (o[k]) collectEventNodes(o[k], out);
    }
  }
}

function locationString(loc: any): string | null {
  if (!loc) return null;
  if (typeof loc === "string") return loc;
  const l = Array.isArray(loc) ? loc[0] : loc;
  const parts: string[] = [];
  if (l?.name) parts.push(String(l.name));
  const addr = l?.address;
  if (addr) {
    if (typeof addr === "string") parts.push(addr);
    else if (addr.addressLocality) parts.push(String(addr.addressLocality));
  }
  return parts.length ? parts.join(" · ") : null;
}

/** Estrae gli eventi dai blocchi JSON-LD di una pagina Eventbrite. */
export function extractEventbriteEvents(html: string): EventoGrezzo[] {
  const scripts = html.match(
    /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
  ) ?? [];
  const nodes: any[] = [];
  for (const s of scripts) {
    const json = s.replace(/^<script[^>]*>/i, "").replace(/<\/script>$/i, "").trim();
    try {
      collectEventNodes(JSON.parse(json), nodes);
    } catch {
      // blocco non parsabile: salta
    }
  }
  const seen = new Set<string>();
  const out: EventoGrezzo[] = [];
  for (const e of nodes) {
    const url = String(e.url ?? "").split("?")[0];
    if (!url || seen.has(url)) continue;
    seen.add(url);
    const img = Array.isArray(e.image) ? e.image[0] : e.image;
    out.push({
      titolo: decodeEntities(String(e.name ?? "")).slice(0, 200),
      descrizione: e.description ? decodeEntities(String(e.description)).slice(0, 500) : null,
      luogo: locationString(e.location),
      inizio: e.startDate ? String(e.startDate) : null,
      fine: e.endDate ? String(e.endDate) : null,
      fonte: "Eventbrite",
      url,
      imageUrl: img ? String(img) : null,
    });
  }
  return out.filter((e) => e.titolo);
}

/** Forza https (alcuni portali locali servono immagini/link su http → mixed-content sull'app https). */
function httpsify(u: string): string {
  return u.replace(/^http:\/\//i, "https://");
}
/** Decodifica le entità numeriche (&#13;, &#8220;, …) e normalizza gli spazi. */
function cleanText(s: string | null): string | null {
  if (!s) return null;
  const t = s.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/\s+/g, " ").trim();
  return t || null;
}

/**
 * Parser dell'XML di un'API eventi in schema E015 v1.2 (usata da Vigevano.city con
 * l'API «Eventi a Vigevano» del portale cittadino Vigevano Network).
 * Restituisce eventi grezzi già strutturati (niente estrazione AI). Endpoint diretto, no mTLS.
 * ⚠️ Specifica del circuito lombardo E015: se la tua città non ha un'API simile, rimuovi
 * questa fonte da eventi-fetch. NB: se il portale ha ANCHE un feed RSS, usare solo una
 * delle due fonti per evitare doppioni (stesso evento, URL diversi).
 */
export function parseEventiVigevanoXml(xml: string): EventoGrezzo[] {
  const out: EventoGrezzo[] = [];
  for (const b of xml.match(/<Event>[\s\S]*?<\/Event>/gi) ?? []) {
    const titolo = cleanText(tag(b, "Name"));
    if (!titolo) continue;
    // Il primo <Description> è testo semplice (il secondo è formatted="true" CDATA HTML).
    const descrizione = cleanText(tag(b, "Description"));
    const inizio = tag(b, "StartDateTime");
    const fine = tag(b, "EndDateTime");
    // Luogo dal blocco <Venue>
    const venue = b.match(/<Venue>[\s\S]*?<\/Venue>/i)?.[0] ?? "";
    const vName = cleanText(tag(venue, "Name"));
    const vStreet = cleanText(tag(venue, "Street"));
    const luogo = [vName, vStreet].filter((s) => s && s.toLowerCase() !== "in remoto").join(", ") || vName;
    // MediaResource: website → url dell'evento, picture → immagine
    let website: string | null = null;
    let imageUrl: string | null = null;
    for (const mr of b.match(/<MediaResource>[\s\S]*?<\/MediaResource>/gi) ?? []) {
      const type = (tag(mr, "Type") || "").toLowerCase();
      const uri = tag(mr, "Uri");
      if (!uri) continue;
      if (type.includes("website")) website = uri;
      else if (type.includes("picture")) imageUrl = uri;
    }
    const contact = tag(b, "ContactPoint");
    const id = tag(b, "Id");
    const url = website
      || (contact && /^https?:\/\//i.test(contact) ? contact : null)
      // fallback: pagina eventi del portale locale + ancora con l'id (adatta l'URL)
      || (id ? `https://eventi.esempiopoli.example/eventi#${id}` : null);
    if (!url) continue;
    out.push({
      titolo: titolo.slice(0, 200),
      descrizione: descrizione ? descrizione.slice(0, 600) : null,
      luogo: luogo || null,
      inizio: inizio || null,
      fine: fine || null,
      fonte: "Esempiopoli Network", // nome della fonte mostrato nell'app
      url: httpsify(url),
      imageUrl: imageUrl ? httpsify(imageUrl) : null,
    });
  }
  return out;
}
