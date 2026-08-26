/** Info minime per la pagina "In arrivo" (le soddisfa sia SectionDef sia FutureTile). */
interface ComingSoonInfo {
  icon: string;
  label: string;
  description: string;
}

export function ComingSoon({ section }: { section: ComingSoonInfo }) {
  return (
    <div className="page page-center">
      <div className="coming-soon">
        <div className="coming-soon-icon" aria-hidden>
          {section.icon}
        </div>
        <h1>{section.label}</h1>
        <p>{section.description}</p>
        <span className="badge">In arrivo</span>
      </div>
    </div>
  );
}
