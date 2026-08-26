/**
 * Skeleton loading condiviso: al posto del testo "Carico…", placeholder che
 * imitano le card in arrivo (percezione di velocità + niente salti di layout).
 */
export function SkeletonCard({ foto = false }: { foto?: boolean }) {
  return (
    <div className="card sk-card" aria-hidden="true">
      {foto && <div className="sk sk-foto" />}
      <div className="sk sk-riga" style={{ width: "42%" }} />
      <div className="sk sk-riga" style={{ width: "88%" }} />
      <div className="sk sk-riga" style={{ width: "70%" }} />
    </div>
  );
}

/** Lista di skeleton card dentro una .page (per sezioni-elenco e fallback delle rotte). */
export function SkeletonLista({ n = 3, foto = false }: { n?: number; foto?: boolean }) {
  return (
    <div className="page" role="status" aria-label="Caricamento in corso">
      {Array.from({ length: n }, (_, i) => (
        <SkeletonCard key={i} foto={foto && i === 0} />
      ))}
    </div>
  );
}
