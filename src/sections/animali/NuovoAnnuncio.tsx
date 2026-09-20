import { useState } from "react";
import { SceltaMedia } from "@/shared/media/SceltaMedia";
import type { User } from "@supabase/supabase-js";
import { MapPicker } from "@/sections/segnalazioni/MapPicker";
import { useD } from "@/shared/i18n/lingua";
import { useFlagRegolamento } from "@/shared/moderazione/useFlagRegolamento";
import { indirizzoDaCoord, inviaAnnuncio } from "./data";
import { CATEGORIE, SPECIE } from "./types";
import type { Categoria, Specie } from "./types";
import { vaiAlCampo } from "@/shared/form/vaiAlCampo";

function nomeIniziale(user: User): string {
  const m = user.user_metadata ?? {};
  return (m.full_name as string) || (m.name as string) || "";
}

export function NuovoAnnuncio({
  user,
  onInviato,
}: {
  user: User;
  onInviato: () => void;
}) {
  const td = useD();
  const reg = useFlagRegolamento();
  const [categoria, setCategoria] = useState<Categoria | "">("");
  const [specie, setSpecie] = useState<Specie | "">("");
  const [descrizione, setDescrizione] = useState("");
  const [pos, setPos] = useState<{ lat: number; lon: number } | null>(null);
  const [via, setVia] = useState<string | null>(null);
  const [nome, setNome] = useState(nomeIniziale(user));
  const [recapito, setRecapito] = useState("");
  const [facebook, setFacebook] = useState("");
  const [instagram, setInstagram] = useState("");
  const [foto, setFoto] = useState<File[]>([]);
  const [video, setVideo] = useState<File | null>(null);
  const [videoInLavoro, setVideoInLavoro] = useState(false);
  const [stato, setStato] = useState<"idle" | "invio">("idle");
  const [errore, setErrore] = useState<string | null>(null);
  const [campoMancante, setCampoMancante] = useState<string | null>(null);

  async function scegliPosizione(p: { lat: number; lon: number }, indirizzo?: string) {
    setPos(p);
    if (campoMancante === "campo-posizione") setCampoMancante(null);
    // indirizzo scritto dall'utente: vale quello, non quello ricavato dalle coordinate
    if (indirizzo) { setVia(indirizzo); return; }
    setVia("…");
    setVia((await indirizzoDaCoord(p.lat, p.lon)) ?? null);
  }

  function primoCampoMancante(): string | null {
    if (!categoria) return "campo-categoria";
    if (!specie) return "campo-specie";
    if (!pos) return "campo-posizione";
    return null;
  }

  async function invia() {
    const mancante = primoCampoMancante();
    if (mancante) {
      setCampoMancante(mancante);
      setErrore(td("Manca qualche informazione: te l'ho evidenziata qui sopra.", "Manca qualche informazione: te l'ho evidenziata qui sopra."));
      vaiAlCampo(mancante);
      return;
    }
    setCampoMancante(null);
    const erroreReg = await reg.primaDiInviare();
    if (erroreReg) { setErrore(erroreReg); return; }
    setStato("invio");
    setErrore(null);
    try {
      await inviaAnnuncio(user.id, {
        categoria: categoria as Categoria,
        specie: specie as Specie,
        descrizione,
        lat: pos!.lat,
        lon: pos!.lon,
        via: via && via !== "…" ? via : null,
        nome,
        recapito,
        facebook,
        instagram,
        foto,
        video,
      });
      onInviato();
    } catch (e) {
      reg.dopoErrore(e instanceof Error ? e.message : null);
      setErrore(e instanceof Error ? e.message : td("Invio non riuscito.", "Invio non riuscito."));
      setStato("idle");
    }
  }

  return (
    <div className="page">
      <p className="onb-hint" style={{ marginTop: 0 }}>
        {td("I campi con", "I campi con")} <span className="campo-req">*</span> {td("sono obbligatori.", "sono obbligatori.")}
      </p>

      <label className="campo-label">
        {td("Tipo di annuncio", "Tipo di annuncio")} <span className="campo-req">*</span>
      </label>
      <div
        id="campo-categoria"
        className={"cat-grid" + (campoMancante === "campo-categoria" ? " campo-invalido-anello" : "")}
      >
        {CATEGORIE.map((c) => (
          <button
            key={c.id}
            className={"cat-btn" + (categoria === c.id ? " is-active" : "")}
            onClick={() => {
              setCategoria(c.id);
              if (campoMancante === "campo-categoria") setCampoMancante(null);
            }}
          >
            <span className="cat-ic" aria-hidden>{c.icon}</span>
            {td(c.label, c.label)}
          </button>
        ))}
      </div>

      <label className="campo-label">
        {td("Animale", "Animale")} <span className="campo-req">*</span>
      </label>
      <div
        id="campo-specie"
        className={"cat-grid" + (campoMancante === "campo-specie" ? " campo-invalido-anello" : "")}
      >
        {SPECIE.map((s) => (
          <button
            key={s.id}
            className={"cat-btn" + (specie === s.id ? " is-active" : "")}
            onClick={() => {
              setSpecie(s.id);
              if (campoMancante === "campo-specie") setCampoMancante(null);
            }}
          >
            <span className="cat-ic" aria-hidden>{s.icon}</span>
            {td(s.label, s.label)}
          </button>
        ))}
      </div>

      <label className="campo-label">{td("Descrizione", "Descrizione")}</label>
      <textarea
        className="onb-input"
        rows={3}
        placeholder={td("Razza, taglia, colore, nome, dettagli…", "Razza, taglia, colore, nome, dettagli…")}
        value={descrizione}
        onChange={(e) => setDescrizione(e.target.value)}
      />

      <label className="campo-label">{td("Foto e video (consigliati)", "Foto e video (consigliati)")}</label>
      <SceltaMedia foto={foto} video={video} onFoto={setFoto} onVideo={setVideo} onOccupato={setVideoInLavoro} />

      <label className="campo-label">
        {td("Dove?", "Dove?")} <span className="campo-req">*</span>
      </label>
      <div
        id="campo-posizione"
        className={campoMancante === "campo-posizione" ? "campo-invalido-anello" : undefined}
      >
        <MapPicker value={pos} onPick={scegliPosizione} />
      </div>
      <p className="onb-hint">
        {via
          ? `📍 ${via}`
          : pos
            ? `${td("Posizione:", "Posizione:")} ${pos.lat.toFixed(5)}, ${pos.lon.toFixed(5)}`
            : td("Tocca la mappa per indicare l'ultimo avvistamento.", "Tocca la mappa per indicare l'ultimo avvistamento.")}
      </p>

      <label className="campo-label">{td("Il tuo nome", "Il tuo nome")}</label>
      <input
        className="onb-input"
        type="text"
        placeholder={td("Nome e cognome", "Nome e cognome")}
        value={nome}
        onChange={(e) => setNome(e.target.value)}
      />

      <label className="campo-label">{td("Recapito (consigliato)", "Recapito (consigliato)")}</label>
      <input
        className="onb-input"
        type="text"
        inputMode="tel"
        placeholder={td("Telefono o email per il ricongiungimento", "Telefono o email per il ricongiungimento")}
        value={recapito}
        onChange={(e) => setRecapito(e.target.value)}
      />
      <p className="onb-hint" style={{ marginTop: 2 }}>{td("Il recapito resta privato (non pubblicato).", "Il recapito resta privato (non pubblicato).")}</p>

      <label className="campo-label">{td("Contatti social (facoltativi, pubblici)", "Contatti social (facoltativi, pubblici)")}</label>
      <input
        className="onb-input"
        type="text"
        placeholder={td("Facebook (profilo, pagina o link)", "Facebook (profilo, pagina o link)")}
        value={facebook}
        onChange={(e) => setFacebook(e.target.value)}
      />
      <input
        className="onb-input"
        type="text"
        placeholder={td("Instagram (@nome o link)", "Instagram (@nome o link)")}
        value={instagram}
        onChange={(e) => setInstagram(e.target.value)}
        style={{ marginTop: 8 }}
      />
      <p className="onb-hint" style={{ marginTop: 2 }}>
        {td("Se li inserisci, vengono mostrati nell'annuncio così la gente può contattarti su FB/Instagram.", "Se li inserisci, vengono mostrati nell'annuncio così la gente può contattarti su FB/Instagram.")}
      </p>

      {reg.elemento}

      {errore && <p className="onb-error">{errore}</p>}

      <button
        className="btn-primario"
        style={{ marginTop: 8, width: "100%", justifyContent: "center" }}
        disabled={stato === "invio" || videoInLavoro}
        onClick={invia}
      >
        {stato === "invio" ? td("Invio…", "Invio…") : videoInLavoro ? td("Attendi il video…", "Attendi il video…") : td("Pubblica annuncio", "Pubblica annuncio")}
      </button>
      <p className="rif-nota">
        {td("L'annuncio viene inviato e pubblicato dopo verifica.", "L'annuncio viene inviato e pubblicato dopo verifica.")}
      </p>
    </div>
  );
}
