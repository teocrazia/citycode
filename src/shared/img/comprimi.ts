/**
 * Comprime un'immagine lato browser prima dell'upload, per ridurre drasticamente
 * storage ed egress (le foto da telefono sono spesso 3–8 MB). Ridimensiona al lato
 * massimo indicato e ricodifica in WebP (JPEG se il browser non sa produrlo). Ricodificando
 * via canvas si perdono anche i metadati EXIF (incluso il GPS) → bonus privacy.
 *
 * Perché 1000px e non di più: nell'app la foto è SEMPRE mostrata come striscia ritagliata
 * (`.segn-foto`: larghezza piena, altezza 180px, `object-fit: cover`), anche nella pagina di
 * dettaglio. Il contenitore è largo al massimo ~690px, quindi 1000px bastano già per il retina.
 * Servire 1600px voleva dire spedire ~600 KB per disegnarne una striscia: è così che a giugno
 * 2026 abbiamo sforato il Cached Egress di Supabase (9,3 GB su 5).
 *
 * ⚠️ Il punto delicato è la DECODIFICA, non la ricodifica. Con il solo `createImageBitmap` una
 * foto su cui la decodifica falliva veniva caricata tale e quale: il 21/07/2026 in bacheca è
 * finita così una foto da 4,3 MB, 4000×3000, con l'EXIF (quindi potenzialmente il GPS) intatto —
 * cioè esattamente i due problemi che questo file dovrebbe evitare, in silenzio. Per questo c'è
 * un secondo tentativo con `<img>`, che usa il decoder nativo del browser e copre i formati che
 * `createImageBitmap` rifiuta.
 *
 * 🔒 Aggiunto il 2026-08-14 (audit sessione 22). La rete di protezione aveva ancora cinque
 * uscite — decodifica fallita, canvas non disponibile, codifica fallita, ricodifica che peggiora
 * il file, eccezione — e tutte finivano allo stesso modo: `return file`, cioè l'ORIGINALE con
 * l'EXIF dentro, verso un bucket pubblico. Ora l'originale non parte mai così com'è: se non si
 * può ricodificare, i metadati si tolgono comunque a livello di BYTE (`senzaMetadati`), senza
 * decodificare l'immagine. Resta un solo caso in cui l'upload viene rifiutato: un formato che
 * nessuno dei due decoder sa leggere e che lo stripper non riconosce. Non è una perdita per il
 * cittadino: se il browser non sa decodificarla, quella foto in bacheca non si vedrebbe comunque.
 */

/** Immagine pronta per il canvas, da qualunque via sia stata decodificata. */
interface Decodificata {
  src: CanvasImageSource;
  w: number;
  h: number;
  /** Libera bitmap o object URL: va chiamata sempre, anche in caso di errore. */
  chiudi(): void;
}

/** Prova prima la via veloce, poi quella che sa leggere tutto ciò che il browser sa mostrare. */
async function decodifica(file: File): Promise<Decodificata | null> {
  if (typeof createImageBitmap === "function") {
    try {
      const bmp = await createImageBitmap(file);
      return { src: bmp, w: bmp.width, h: bmp.height, chiudi: () => bmp.close?.() };
    } catch {
      /* formato non gestito da createImageBitmap: si ripiega su <img> */
    }
  }

  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((risolvi, rifiuta) => {
      const i = new Image();
      i.onload = () => risolvi(i);
      i.onerror = () => rifiuta(new Error("decodifica non riuscita"));
      i.src = url;
    });
    return {
      src: img,
      w: img.naturalWidth,
      h: img.naturalHeight,
      chiudi: () => URL.revokeObjectURL(url),
    };
  } catch {
    URL.revokeObjectURL(url);
    return null;
  }
}

/** Codifica il canvas nel formato richiesto; null se il browser non sa produrlo. */
function codifica(canvas: HTMLCanvasElement, tipo: string, qualita: number): Promise<Blob | null> {
  return new Promise((r) => canvas.toBlob((b) => r(b && b.type === tipo ? b : null), tipo, qualita));
}

/** Ridimensiona e ricodifica passando dal canvas. null se una qualsiasi tappa non riesce. */
async function ricodifica(file: File, maxLato: number, qualita: number): Promise<Blob | null> {
  const dec = await decodifica(file);
  if (!dec) return null;

  try {
    const scala = Math.min(1, maxLato / Math.max(dec.w, dec.h));
    const w = Math.round(dec.w * scala);
    const h = Math.round(dec.h * scala);
    if (!w || !h) return null;

    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(dec.src, 0, 0, w, h);

    // WebP pesa ~30% meno del JPEG a parità di resa; Safari < 16 non sa produrlo → JPEG.
    return (await codifica(canvas, "image/webp", qualita))
      ?? (await codifica(canvas, "image/jpeg", qualita));
  } catch {
    return null;
  } finally {
    dec.chiudi();
  }
}

// ─────────────────────────────────────────────────────────────────────────────────────────────
// Rimozione dei metadati senza decodificare l'immagine.
//
// Serve quando il canvas non è praticabile. Si lavora sui byte del contenitore: in JPEG, PNG e
// WebP i metadati stanno in blocchi delimitati e riconoscibili, che si possono saltare copiando
// tutto il resto. I pixel non si toccano, quindi non c'è perdita di qualità: cambia solo che
// spariscono EXIF (GPS, modello del telefono, data), XMP, IPTC e i commenti.
// Se la struttura non torna, si restituisce null: meglio non riscrivere un file che non abbiamo
// capito.

function unisci(pezzi: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const totale = pezzi.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(new ArrayBuffer(totale));
  let off = 0;
  for (const p of pezzi) { out.set(p, off); off += p.length; }
  return out;
}

/** Rimette i byte ripuliti in un File con lo stesso nome e tipo dell'originale. */
function comeFile(byte: Uint8Array<ArrayBuffer>, file: File): File {
  return new File([byte], file.name, { type: file.type });
}

/** JPEG: si scartano i segmenti APP1…APP15 (Exif, XMP, IPTC) e i commenti; APP0/JFIF resta. */
function jpegPulito(b: Uint8Array, file: File): File | null {
  const pezzi: Uint8Array[] = [b.subarray(0, 2)];
  let i = 2;
  while (i + 1 < b.length) {
    if (b[i] !== 0xff) return null; // struttura inattesa
    let m = b[i + 1];
    while (m === 0xff && i + 2 < b.length) { i++; m = b[i + 1]; } // byte di riempimento
    if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { // marker senza payload
      pezzi.push(b.subarray(i, i + 2));
      i += 2;
      continue;
    }
    if (m === 0xda) { pezzi.push(b.subarray(i)); break; } // SOS: da qui in poi ci sono i pixel
    if (i + 4 > b.length) return null;
    const len = (b[i + 2] << 8) | b[i + 3];
    if (len < 2 || i + 2 + len > b.length) return null;
    const daScartare = (m >= 0xe1 && m <= 0xef) || m === 0xfe;
    if (!daScartare) pezzi.push(b.subarray(i, i + 2 + len));
    i += 2 + len;
  }
  return comeFile(unisci(pezzi), file);
}

/** PNG: si scartano i chunk di metadati (eXIf, testo, data); tutti gli altri si copiano. */
function pngPulito(b: Uint8Array, file: File): File | null {
  const testo = new TextDecoder("latin1");
  const scarta = new Set(["eXIf", "tEXt", "zTXt", "iTXt", "tIME"]);
  const pezzi: Uint8Array[] = [b.subarray(0, 8)];
  let i = 8;
  while (i + 8 <= b.length) {
    const len = new DataView(b.buffer, b.byteOffset + i, 4).getUint32(0);
    const tipo = testo.decode(b.subarray(i + 4, i + 8));
    const fine = i + 12 + len; // 4 lunghezza + 4 tipo + dati + 4 CRC
    if (fine > b.length) return null;
    if (!scarta.has(tipo)) pezzi.push(b.subarray(i, fine));
    i = fine;
    if (tipo === "IEND") break;
  }
  return comeFile(unisci(pezzi), file);
}

/** WebP: contenitore RIFF, si scartano i chunk EXIF e XMP e si riscrive la lunghezza totale. */
function webpPulito(b: Uint8Array, file: File): File | null {
  const testo = new TextDecoder("latin1");
  const scarta = new Set(["EXIF", "XMP "]);
  const pezzi: Uint8Array[] = [b.subarray(0, 12)]; // "RIFF" + lunghezza + "WEBP"
  let i = 12;
  while (i + 8 <= b.length) {
    const tipo = testo.decode(b.subarray(i, i + 4));
    const len = new DataView(b.buffer, b.byteOffset + i + 4, 4).getUint32(0, true);
    const fine = i + 8 + len + (len % 2); // i chunk sono allineati a byte pari
    if (fine > b.length) return null;
    if (!scarta.has(tipo)) pezzi.push(b.subarray(i, fine));
    i = fine;
  }
  const out = unisci(pezzi);
  // La lunghezza dichiarata dopo "RIFF" conta tutto ciò che segue quei 4 byte: va aggiornata,
  // altrimenti il file resta valido per i decoder tolleranti ma sbagliato per gli altri.
  new DataView(out.buffer, out.byteOffset, out.length).setUint32(4, out.length - 8, true);
  return comeFile(out, file);
}

/** Toglie i metadati dai formati che sappiamo leggere byte per byte. null se non è uno di quelli. */
async function senzaMetadati(file: File): Promise<File | null> {
  let b: Uint8Array;
  try { b = new Uint8Array(await file.arrayBuffer()); } catch { return null; }
  if (b.length < 16) return null;

  try {
    if (b[0] === 0xff && b[1] === 0xd8) return jpegPulito(b, file);
    if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return pngPulito(b, file);
    const testa = new TextDecoder("latin1").decode(b.subarray(0, 12));
    if (testa.startsWith("RIFF") && testa.endsWith("WEBP")) return webpPulito(b, file);
  } catch {
    return null; // file malformato: non lo riscriviamo
  }
  return null;
}

export async function comprimiImmagine(
  file: File,
  maxLato = 1000,
  qualita = 0.72,
): Promise<File> {
  if (!file.type.startsWith("image/")) return file;

  const blob = await ricodifica(file, maxLato, qualita);

  // Si tiene la versione ricodificata anche quando NON fa risparmiare qualche KB: il passaggio
  // dal canvas è ciò che elimina l'EXIF, e su una foto che finisce in una bacheca pubblica non
  // portarsi dietro le coordinate GPS vale più di un file leggermente più grande. Solo se la
  // ricodifica peggiora nettamente il file (immagini già ottimizzate) si preferisce l'originale
  // — ma ripulito, mai com'è.
  if (blob && blob.size <= file.size * 1.15) {
    const ext = blob.type === "image/webp" ? "webp" : "jpg";
    const nome = file.name.replace(/\.\w+$/, "") + "." + ext;
    return new File([blob], nome, { type: blob.type });
  }

  const pulito = await senzaMetadati(file);
  if (pulito) return pulito;

  // Nessuno stripper per questo formato: se almeno la ricodifica è riuscita si usa quella (il
  // canvas ha già tolto i metadati), altrimenti la foto è illeggibile per questo browser e non
  // la carichiamo — meglio dirlo che pubblicare un file che non si vede e che porta il GPS.
  if (blob) {
    const ext = blob.type === "image/webp" ? "webp" : "jpg";
    return new File([blob], file.name.replace(/\.\w+$/, "") + "." + ext, { type: blob.type });
  }
  throw new Error(
    "Non riusciamo a leggere questa foto (formato non supportato dal tuo browser). " +
    "Riprova con un'altra foto, oppure salvala in JPEG.",
  );
}

/** Opzioni di upload Supabase Storage consigliate: cache lunga (file con nome univoco/immutabile). */
export const UPLOAD_OPTS_CACHE = { cacheControl: "2592000" }; // 30 giorni
