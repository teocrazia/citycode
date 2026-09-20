import { supabase } from "@/shared/supabase/client";
import { comprimiImmagine, UPLOAD_OPTS_CACHE } from "@/shared/img/comprimi";
import { erroreFoto } from "@/shared/img/fotoAttesa";

/**
 * Foto e video di segnalazioni e annunci animali (migration 0084): fino a 3 foto e 1 video,
 * caricati nei bucket PRIVATI («<bucket>-attesa», «<bucket>-video-attesa»). Il server li rende
 * pubblici all'approvazione.
 */

export const MAX_FOTO = 3;
export const VIDEO_MAX_MB = 20;
export const VIDEO_MAX_SECONDI = 30;
export const TIPI_VIDEO = ["video/mp4", "video/quicktime", "video/webm"];

/**
 * Video approvato: non sta su Supabase ma sull'hosting Aruba, dove lo sposta il server
 * all'approvazione (supabase/functions/_shared/video-aruba.ts), per non consumare la banda.
 */
export function urlVideoPubblico(tabella: string, id: string, videoPath: string): string | null {
  const ext = videoPath.split(".").pop()?.toLowerCase() ?? "";
  if (!["mp4", "mov", "webm"].includes(ext)) return null;
  return `https://www.esempiopoli.city/video/${tabella}/${id}.${ext}`;
}

/** Durata di un video letta dal browser, in secondi (null se non leggibile). */
export function durataVideo(file: File): Promise<number | null> {
  return new Promise((ok) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement("video");
    v.preload = "metadata";
    const fine = (d: number | null) => { URL.revokeObjectURL(url); ok(d); };
    v.onloadedmetadata = () => fine(Number.isFinite(v.duration) ? v.duration : null);
    v.onerror = () => fine(null);
    setTimeout(() => fine(null), 8000);
    v.src = url;
  });
}

/** Peso massimo del video SCELTO: il telefono lo comprime prima di caricarlo (al massimo VIDEO_MAX_MB). */
export const VIDEO_ORIGINALE_MAX_MB = 300;
const LATO_MAX = 1280; // 720p
const BITRATE_VIDEO = 1_500_000;
const BITRATE_AUDIO = 96_000;

/** Controlla un video appena scelto: ritorna un messaggio d'errore o null. */
export async function controllaVideo(file: File): Promise<string | null> {
  if (!TIPI_VIDEO.includes(file.type)) return "Formato del video non supportato: usa un video MP4, MOV o WebM.";
  if (file.size > VIDEO_ORIGINALE_MAX_MB * 1024 * 1024) return `Il video è troppo pesante: accorcialo a ${VIDEO_MAX_SECONDI} secondi.`;
  const d = await durataVideo(file);
  // Alcuni browser non leggono i video HEVC dell'iPhone: in quel caso la durata la controlla la compressione.
  if (d !== null && d > VIDEO_MAX_SECONDI + 0.5) return `Il video dura ${Math.round(d)} secondi: il massimo è ${VIDEO_MAX_SECONDI}.`;
  return null;
}

/**
 * Comprime il video sul telefono prima dell'invio: 720p, circa 1,5 Mbps, MP4 (H.264). Un video da
 * 13 secondi dell'iPhone passa da ~17 MB a ~2,5 MB. Usa WebCodecs tramite mediabunny, caricato solo
 * quando serve. Se il browser non sa comprimere, si tiene l'originale purché stia nei VIDEO_MAX_MB.
 */
export async function preparaVideo(file: File, avanzamento?: (p: number) => void): Promise<File> {
  const troppoPesante = `Il video è troppo pesante: il massimo è ${VIDEO_MAX_MB} MB.`;
  let compresso: File | null = null;
  try {
    compresso = await comprimiVideo(file, avanzamento);
  } catch (e) {
    if (e instanceof Error && e.message.startsWith("Il video dura")) throw e;
    console.warn("compressione video non riuscita", e);
  }
  const scelto = compresso && compresso.size < file.size ? compresso : file;
  if (scelto.size > VIDEO_MAX_MB * 1024 * 1024) {
    throw new Error(compresso ? troppoPesante : `Non riesco a comprimere questo video sul tuo dispositivo e supera i ${VIDEO_MAX_MB} MB: prova con un video più corto.`);
  }
  return scelto;
}

async function comprimiVideo(file: File, avanzamento?: (p: number) => void): Promise<File> {
  const mb = await import("mediabunny");
  const input = new mb.Input({ source: new mb.BlobSource(file), formats: mb.ALL_FORMATS });
  try {
    const durata = await input.computeDuration();
    if (durata > VIDEO_MAX_SECONDI + 0.5) throw new Error(`Il video dura ${Math.round(durata)} secondi: il massimo è ${VIDEO_MAX_SECONDI}.`);
    const traccia = await input.getPrimaryVideoTrack();
    if (!traccia || !(await traccia.canDecode())) throw new Error("video non decodificabile");
    const [lw, lh] = [await traccia.getDisplayWidth(), await traccia.getDisplayHeight()];
    const scala = Math.min(1, LATO_MAX / Math.max(lw, lh));
    const pari = (n: number) => Math.max(2, Math.round((n * scala) / 2) * 2);
    const [width, height] = [pari(lw), pari(lh)];
    const codecVideo = await mb.getFirstEncodableVideoCodec(["avc"], { width, height, bitrate: BITRATE_VIDEO });
    if (!codecVideo) throw new Error("H.264 non disponibile");
    const codecAudio = await mb.getFirstEncodableAudioCodec(["aac", "opus"], { numberOfChannels: 2, sampleRate: 48000, bitrate: BITRATE_AUDIO });

    const output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: "in-memory" }), target: new mb.BufferTarget() });
    const conversione = await mb.Conversion.init({
      input, output, showWarnings: false,
      video: {
        width, height, fit: "fill", codec: codecVideo, allowTransformationMetadata: false,
        quality: new mb.Quality({ bitrate: BITRATE_VIDEO }), forceTranscode: true,
      },
      audio: codecAudio
        ? { codec: codecAudio, numberOfChannels: 2, quality: new mb.Quality({ bitrate: BITRATE_AUDIO }) }
        : { discard: true },
    });
    if (!conversione.isValid) throw new Error("conversione non valida");
    if (avanzamento) conversione.onProgress = (p) => avanzamento(p);
    await conversione.execute();
    const buffer = output.target.buffer;
    if (!buffer) throw new Error("uscita vuota");
    return new File([buffer], file.name.replace(/\.[^.]+$/, "") + ".mp4", { type: "video/mp4" });
  } finally {
    input.dispose();
  }
}

export interface MediaCaricati {
  foto_path: string | null;
  foto_extra: string[];
  video_path: string | null;
}

/** Carica foto (compresse) e video nei bucket privati, nella cartella dell'utente. */
export async function caricaMedia(bucket: string, userId: string, foto: File[], video: File | null): Promise<MediaCaricati> {
  if (!supabase) throw new Error("Servizio non disponibile.");
  const percorsi: string[] = [];
  for (const [i, f] of foto.slice(0, MAX_FOTO).entries()) {
    const compressa = await comprimiImmagine(f);
    const ext = compressa.name.split(".").pop()?.toLowerCase() || "jpg";
    const path = `${userId}/${Date.now()}-${i}.${ext}`;
    const { error } = await supabase.storage.from(`${bucket}-attesa`)
      .upload(path, compressa, { upsert: false, contentType: compressa.type, ...UPLOAD_OPTS_CACHE });
    if (error) throw new Error(erroreFoto(error.message));
    percorsi.push(path);
  }
  let video_path: string | null = null;
  if (video) {
    const ext = video.type === "video/quicktime" ? "mov" : video.type === "video/webm" ? "webm" : "mp4";
    const path = `${userId}/${Date.now()}-video.${ext}`;
    const { error } = await supabase.storage.from(`${bucket}-video-attesa`)
      .upload(path, video, { upsert: false, contentType: video.type, ...UPLOAD_OPTS_CACHE });
    if (error) {
      const m = error.message;
      throw new Error(/size|too large|exceeded/i.test(m) ? `Il video è troppo pesante: il massimo è ${VIDEO_MAX_MB} MB.`
        : /row-level security|policy/i.test(m) ? "Hai raggiunto il limite di video per oggi. Riprova domani."
        : /mime|type/i.test(m) ? "Formato del video non supportato: usa un video MP4, MOV o WebM."
        : `Caricamento del video non riuscito: ${m}`);
    }
    video_path = path;
  }
  return { foto_path: percorsi[0] ?? null, foto_extra: percorsi.slice(1), video_path };
}
