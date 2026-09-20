import { useEffect, useState } from "react";
import { useD } from "@/shared/i18n/lingua";
import { controllaVideo, MAX_FOTO, preparaVideo, VIDEO_MAX_SECONDI } from "./media";

/** Campo del modulo: fino a 3 foto e 1 video, con anteprima e controlli prima dell'invio. */
export function SceltaMedia({ foto, video, onFoto, onVideo, onOccupato }: {
  foto: File[]; video: File | null; onFoto: (f: File[]) => void; onVideo: (v: File | null) => void;
  /** true mentre il video si comprime: il modulo non deve inviare senza. */
  onOccupato?: (occupato: boolean) => void;
}) {
  const td = useD();
  const [errore, setErrore] = useState<string | null>(null);
  // null = fermo; 0..1 = compressione in corso
  const [lavoro, setLavoro] = useState<number | null>(null);
  const [anteprime, setAnteprime] = useState<string[]>([]);

  useEffect(() => {
    const url = foto.map((f) => URL.createObjectURL(f));
    setAnteprime(url);
    return () => url.forEach((u) => URL.revokeObjectURL(u));
  }, [foto]);

  function aggiungiFoto(files: FileList | null) {
    setErrore(null);
    const nuove = [...foto, ...Array.from(files ?? [])].filter((f) => f.type.startsWith("image/"));
    if (nuove.length > MAX_FOTO) setErrore(td(`Puoi allegare al massimo ${MAX_FOTO} foto: ho tenuto le prime ${MAX_FOTO}.`, `Puoi allegare al massimo ${MAX_FOTO} foto: ho tenuto le prime ${MAX_FOTO}.`));
    onFoto(nuove.slice(0, MAX_FOTO));
  }

  async function scegliVideo(file: File | undefined) {
    setErrore(null);
    if (!file) return;
    setLavoro(0);
    onOccupato?.(true);
    try {
      const problema = await controllaVideo(file);
      if (problema) throw new Error(problema);
      onVideo(await preparaVideo(file, (p) => setLavoro(p)));
    } catch (e) {
      setErrore(e instanceof Error ? e.message : String(e));
      onVideo(null);
    } finally {
      setLavoro(null);
      onOccupato?.(false);
    }
  }

  return (
    <div className="media-scelta">
      {anteprime.length > 0 && (
        <div className="media-anteprime">
          {anteprime.map((u, i) => (
            <div key={u} className="media-anteprima">
              <img src={u} alt={td(`Foto ${i + 1}`, `Foto ${i + 1}`)} />
              <button type="button" aria-label={td("Togli questa foto", "Togli questa foto")} onClick={() => onFoto(foto.filter((_, k) => k !== i))}>✕</button>
            </div>
          ))}
        </div>
      )}
      <div className="media-pulsanti">
        {foto.length < MAX_FOTO && (
          <label className="btn-secondario media-pulsante">
            📷 {foto.length ? td("Aggiungi foto", "Aggiungi foto") : td("Aggiungi foto", "Aggiungi foto")} ({foto.length}/{MAX_FOTO})
            <input type="file" accept="image/*" multiple hidden onChange={(e) => { aggiungiFoto(e.target.files); e.target.value = ""; }} />
          </label>
        )}
        {!video && lavoro === null && (
          <label className="btn-secondario media-pulsante">
            🎥 {td("Aggiungi un video", "Aggiungi un video")}
            <input type="file" accept="video/mp4,video/quicktime,video/webm" hidden onChange={(e) => { void scegliVideo(e.target.files?.[0]); e.target.value = ""; }} />
          </label>
        )}
        {lavoro !== null && (
          <p className="media-video-scelto" role="status" aria-live="polite">
            🎥 {td("Comprimo il video…", "Comprimo il video…")} {Math.round(lavoro * 100)}%
          </p>
        )}
      </div>
      {video && (
        <p className="media-video-scelto">
          🎥 {video.name} · {(video.size / 1024 / 1024).toFixed(1).replace(".", ",")} MB
          <button type="button" className="media-togli" onClick={() => onVideo(null)}>{td("Togli", "Togli")}</button>
        </p>
      )}
      <p className="onb-hint">{td(`Fino a ${MAX_FOTO} foto e un video di massimo ${VIDEO_MAX_SECONDI} secondi: lo comprimo io prima dell'invio.`, `Fino a ${MAX_FOTO} foto e un video di massimo ${VIDEO_MAX_SECONDI} secondi: lo comprimo io prima dell'invio.`)}</p>
      {errore && <p className="onb-error">{errore}</p>}
    </div>
  );
}
