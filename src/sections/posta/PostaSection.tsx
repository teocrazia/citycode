import type React from "react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/shared/auth/useAuth";
import { useD } from "@/shared/i18n/lingua";
import { Icona } from "@/app/icone";
import { SkeletonLista } from "@/shared/ui/Skeleton";
import { Login } from "@/sections/segnalazioni/Login";
import { getPosta, segnaLetta, segnaMessaggiLetti, STATI, TIPI, ultimaLettura, type TipoPosta, type VocePosta } from "./data";

/**
 * «La mia posta»: un posto solo dove il cittadino ritrova quello che ha mandato — segnalazioni,
 * annunci, eventi, luoghi, comunicati, suggerimenti — con lo stato e le risposte ricevute.
 * Prima bisognava sapere in quale sezione guardare, e le risposte le vedeva solo chi ci tornava.
 */

const data = (iso: string) =>
  new Date(iso).toLocaleDateString("it-IT", { timeZone: "Europe/Rome", day: "numeric", month: "long" });

function Voce({ v, nuova }: { v: VocePosta; nuova: boolean }) {
  const td = useD();
  const stato = STATI[v.stato] ?? { testo: v.stato, tono: "attesa" as const };
  const Contenitore = v.tipo === "messaggi"
    ? ({ children, className }: { children: React.ReactNode; className: string }) => <div className={className}>{children}</div>
    : ({ children, className }: { children: React.ReactNode; className: string }) => (
        <Link to={TIPI[v.tipo].to(v.id)} className={className} viewTransition>{children}</Link>
      );
  return (
    <Contenitore className={"posta-voce" + (nuova ? " is-nuova" : "")}>
      <span className="posta-riga1">
        <span className="posta-titolo">{v.titolo}</span>
        <span className={"posta-stato is-" + stato.tono}>{td(stato.testo, stato.testo)}</span>
      </span>
      {v.dettaglio && <span className="posta-dettaglio">{v.dettaglio}</span>}
      <span className="posta-data">{td("Inviato il", "Inviato il")} {data(v.created_at)}</span>
      {v.risposta && (
        <span className="posta-risposta">
          <strong>{td("Risposta", "Risposta")}{v.risposta_at ? ` · ${data(v.risposta_at)}` : ""}</strong>
          <span>{v.risposta}</span>
        </span>
      )}
    </Contenitore>
  );
}

export function PostaSection() {
  const td = useD();
  const { user, loading } = useAuth();
  const [voci, setVoci] = useState<VocePosta[] | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  // Fotografia dell'ultima apertura PRIMA di aggiornarla: serve a evidenziare le novità di adesso.
  const [letta] = useState(() => ultimaLettura());

  useEffect(() => {
    if (!user) return;
    let vivo = true;
    getPosta()
      .then((v) => {
        if (!vivo) return;
        setVoci(v);
        segnaLetta();
        if (v.some((x) => x.tipo === "messaggi" && x.stato === "nuovo")) void segnaMessaggiLetti();
      })
      .catch((e) => { if (vivo) setErrore(e instanceof Error ? e.message : String(e)); });
    return () => { vivo = false; };
  }, [user]);

  const gruppi = useMemo(() => {
    const per = new Map<TipoPosta, VocePosta[]>();
    for (const v of voci ?? []) {
      const lista = per.get(v.tipo) ?? [];
      lista.push(v);
      per.set(v.tipo, lista);
    }
    return [...per.entries()];
  }, [voci]);

  if (loading) return <SkeletonLista n={3} />;
  if (!user) {
    return (
      <div className="page">
        <h1 className="rif-title">📬 {td("La mia posta", "La mia posta")}</h1>
        <p className="rif-sub">{td("Accedi per vedere quello che hai inviato e le risposte.", "Accedi per vedere quello che hai inviato e le risposte.")}</p>
        <Login />
      </div>
    );
  }

  return (
    <div className="page">
      <h1 className="rif-title">📬 {td("La mia posta", "La mia posta")}</h1>
      <p className="rif-sub">
        {td("Tutto quello che hai inviato, con lo stato e le risposte.", "Tutto quello che hai inviato, con lo stato e le risposte.")}
      </p>

      {errore && <p className="onb-error">{errore}</p>}
      {!voci && !errore && <SkeletonLista n={3} />}

      {voci && !voci.length && (
        <div className="card">
          <p>{td("Non hai ancora inviato niente.", "Non hai ancora inviato niente.")}</p>
          <p className="rif-nota">
            {td("Da qui in poi troverai qui le tue segnalazioni, gli annunci, gli eventi proposti e le risposte che ricevi.",
                "Da qui in poi troverai qui le tue segnalazioni, gli annunci, gli eventi proposti e le risposte che ricevi.")}
          </p>
          <Link className="btn-primario" to="/segnalazioni" style={{ marginTop: 10 }} viewTransition>
            {td("Invia una segnalazione", "Invia una segnalazione")}
          </Link>
        </div>
      )}

      {gruppi.map(([tipo, lista]) => (
        <section key={tipo} className="posta-gruppo">
          <h2 className="posta-gruppo-tit">
            <span className="posta-gruppo-ic" aria-hidden><Icona nome={TIPI[tipo].ic} size={18} /></span>
            {td(TIPI[tipo].label, TIPI[tipo].label)}
            <span className="posta-conta">{lista.length}</span>
          </h2>
          {lista.map((v) => (
            <Voce key={`${v.tipo}-${v.id}`} v={v} nuova={Boolean(letta) && Date.parse(v.novita_at) > letta} />
          ))}
        </section>
      ))}
    </div>
  );
}
