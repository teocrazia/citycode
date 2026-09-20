import { useUrlFoto } from "@/shared/img/fotoAttesa";
import { urlVideoPubblico } from "@/shared/media/media";

/**
 * Foto (fino a 3, scorrevoli) e video di una segnalazione o di un annuncio. Pubblici o ancora
 * privati (URL firmati per autore e moderatori). Il video non si scarica finché non si preme play.
 */
function Foto({ bucket, path, inAttesa, alt }: { bucket: string; path: string; inAttesa?: boolean | null; alt: string }) {
  const url = useUrlFoto(bucket, path, inAttesa);
  return url ? <img className="segn-foto media-foto" src={url} alt={alt} loading="lazy" /> : <div className="segn-foto media-foto" />;
}

function Video({ bucket, id, path, inAttesa }: { bucket: string; id: string; path: string; inAttesa?: boolean | null }) {
  // In attesa: URL firmato dal bucket privato. Approvato: archiviato sull'hosting Aruba.
  const firmato = useUrlFoto(`${bucket}-video`, path, inAttesa);
  const url = inAttesa ? firmato : urlVideoPubblico(bucket, id, path);
  if (!url) return null;
  return <video className="media-video" src={url} controls preload="none" playsInline />;
}

export function GalleriaMedia({ bucket, id, fotoPath, fotoExtra, videoPath, inAttesa, alt }: {
  bucket: string; id: string; fotoPath: string | null; fotoExtra?: string[] | null; videoPath?: string | null;
  inAttesa?: boolean | null; alt: string;
}) {
  const foto = [fotoPath, ...(fotoExtra ?? [])].filter((p): p is string => Boolean(p));
  if (!foto.length && !videoPath) return null;
  return (
    <div className="media-galleria">
      {foto.length > 0 && (
        <div className={"media-scorri" + (foto.length > 1 ? " is-multi" : "")}>
          {foto.map((p, i) => (
            <div key={p} className="media-slide">
              <Foto bucket={bucket} path={p} inAttesa={inAttesa} alt={foto.length > 1 ? `${alt} (${i + 1} di ${foto.length})` : alt} />
              {foto.length > 1 && <span className="media-conta">{i + 1}/{foto.length}</span>}
            </div>
          ))}
        </div>
      )}
      {videoPath && <Video bucket={bucket} id={id} path={videoPath} inAttesa={inAttesa} />}
    </div>
  );
}
