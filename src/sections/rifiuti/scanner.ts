// Scanner codice a barre → "dove lo butto?". Dato un EAN, interroga Open Food Facts
// (open data, ha CORS → chiamabile dal frontend) e mappa i materiali dell'imballaggio sui
// bidoni della raccolta locale. Copertura buona per cibo/bevande; quando non trova, la UI ricade sul
// glossario testuale.

export interface MaterialeImballo {
  materiale: string;   // descrizione it (es. "Plastica")
  forma: string | null; // es. "Bottiglia"
  bin: string;         // codice bidone (vedi BIN_META)
}

export interface ProdottoScansionato {
  ean: string;
  nome: string | null;
  marca: string | null;
  imballi: MaterialeImballo[];
}

// OFF material id (en:...) -> codice bidone locale
function materialeToBin(matId: string): { label: string; bin: string } {
  const m = matId.replace(/^en:/, "");
  if (/plastic|pet|hdpe|ldpe|pp|ps|pvc|polystyrene/.test(m)) return { label: "Plastica", bin: "plastica" };
  if (/glass/.test(m)) return { label: "Vetro", bin: "vetro_lattine" };
  if (/alumin|steel|metal|tinplate|can|tin/.test(m)) return { label: "Metallo (lattine)", bin: "vetro_lattine" };
  if (/cardboard|paperboard|carton|paper/.test(m)) return { label: "Carta e cartone", bin: "carta" };
  if (/brick|tetra|multilayer/.test(m)) return { label: "Tetrapak", bin: "carta" };
  if (/wood/.test(m)) return { label: "Legno", bin: "ecocentro" };
  return { label: m ? m.replace(/-/g, " ") : "Materiale", bin: "altro" };
}

function forma(shapeId: unknown): string | null {
  if (!shapeId || typeof shapeId !== "string") return null;
  const s = shapeId.replace(/^en:/, "").replace(/-/g, " ");
  const map: Record<string, string> = {
    bottle: "Bottiglia", jar: "Vasetto", lid: "Tappo/coperchio", can: "Lattina",
    "drink can": "Lattina", box: "Scatola", bag: "Sacchetto", film: "Pellicola",
    tray: "Vaschetta", pot: "Vasetto", cap: "Tappo", label: "Etichetta",
  };
  return map[s] ?? (s.charAt(0).toUpperCase() + s.slice(1));
}

const OFF_URL = (ean: string) =>
  `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(ean)}.json` +
  `?fields=product_name,brands,packagings`;

/** Cerca un EAN su Open Food Facts. Ritorna null se il prodotto non è in archivio. */
export async function scansionaEan(ean: string): Promise<ProdottoScansionato | null> {
  const res = await fetch(OFF_URL(ean), { headers: { Accept: "application/json" } });
  if (!res.ok) return null;
  const data = await res.json();
  if (data?.status !== 1 || !data.product) return null;
  const p = data.product;

  const imballi: MaterialeImballo[] = [];
  const seen = new Set<string>();
  for (const pk of (p.packagings ?? []) as any[]) {
    const matRaw = typeof pk.material === "object" ? pk.material?.id : pk.material;
    if (!matRaw) continue;
    const { label, bin } = materialeToBin(String(matRaw));
    const shapeRaw = typeof pk.shape === "object" ? pk.shape?.id : pk.shape;
    const key = `${bin}|${shapeRaw ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    imballi.push({ materiale: label, forma: forma(shapeRaw), bin });
  }

  return {
    ean,
    nome: p.product_name || null,
    marca: p.brands || null,
    imballi,
  };
}
