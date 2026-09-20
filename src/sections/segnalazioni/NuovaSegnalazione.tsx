import { useState } from "react";
import { SceltaMedia } from "@/shared/media/SceltaMedia";
import { useNavigate } from "react-router-dom";
import type { User } from "@supabase/supabase-js";
import { MapPicker } from "./MapPicker";
import { indirizzoDaCoord, inviaSegnalazione } from "./data";
import { CATEGORIE } from "./types";
import type { Categoria } from "./types";
import { vaiAlCampo } from "@/shared/form/vaiAlCampo";
import { useD } from "@/shared/i18n/lingua";
import { useFlagRegolamento } from "@/shared/moderazione/useFlagRegolamento";

function nomeIniziale(user: User): string {
  const m = user.user_metadata ?? {};
  return (m.full_name as string) || (m.name as string) || "";
}

export function NuovaSegnalazione({
  user,
  onInviata,
}: {
  user: User;
  onInviata: () => void;
}) {
  const td = useD();
  const navigate = useNavigate();
  const reg = useFlagRegolamento();
  const [categoria, setCategoria] = useState<Categoria | "">("");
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
    if (!descrizione.trim()) return "campo-descrizione";
    if (!pos) return "campo-posizione";
    if (!nome.trim()) return "campo-nome";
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
      await inviaSegnalazione(user.id, {
        categoria: categoria as Categoria,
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
      onInviata();
    } catch (e) {
      reg.dopoErrore(e instanceof Error ? e.message : null);
      setErrore(e instanceof Error ? e.message : td("Invio non riuscito.", "Invio non riuscito."));
      setStato("idle");
    }
  }

  return (
    <div className="page">
      <p className="onb-sub" style={{ marginTop: 0 }}>
        {td("Segnala un problema in città: buche, rifiuti, cose pericolanti, oggetti smarriti…", "Segnala un problema in città: buche, rifiuti, cose pericolanti, oggetti smarriti…")}
      </p>
      <p className="onb-hint" style={{ marginTop: -6 }}>
        {td("I campi con", "I campi con")} <span className="campo-req">*</span> {td("sono obbligatori.", "sono obbligatori.")}
      </p>

      <label className="campo-label">
        {td("Tipo di segnalazione", "Tipo di segnalazione")} <span className="campo-req">*</span>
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
        {/* Non è una categoria: chi cerca "animali" qui viene portato all'annuncio nella sezione
            dedicata, che ha i campi giusti (specie, smarrito/ritrovato/adozione) e la sua bacheca. */}
        <button className="cat-btn cat-btn-rimando" onClick={() => navigate("/animali?vista=pubblica")}>
          <span className="cat-ic" aria-hidden>🐾</span>
          {td("Animali smarriti, ritrovati o in adozione", "Animali smarriti, ritrovati o in adozione")}
          <span className="cat-freccia" aria-hidden>→</span>
        </button>
      </div>

      <label className="campo-label">
        {td("Descrizione", "Descrizione")} <span className="campo-req">*</span>
      </label>
      <textarea
        id="campo-descrizione"
        className={"onb-input" + (campoMancante === "campo-descrizione" ? " campo-invalido" : "")}
        rows={3}
        placeholder={td("Descrivi il problema…", "Descrivi il problema…")}
        value={descrizione}
        onChange={(e) => {
          setDescrizione(e.target.value);
          if (campoMancante === "campo-descrizione" && e.target.value.trim()) setCampoMancante(null);
        }}
      />

      <label className="campo-label">{td("Foto e video (facoltativi)", "Foto e video (facoltativi)")}</label>
      <div className="foto-privacy-banner">
        <span className="foto-privacy-icon" aria-hidden>🚫</span>
        <div>
          <strong>{td("Niente volti né targhe.", "Niente volti né targhe.")}</strong>{" "}
          {td(
            "Per rispetto della privacy, prima di scattare foto o girare video assicurati che non si vedano persone riconoscibili o targhe leggibili: i contenuti che le mostrano non verranno pubblicati.",
            "Per rispetto della privacy, prima di scattare foto o girare video assicurati che non si vedano persone riconoscibili o targhe leggibili: i contenuti che le mostrano non verranno pubblicati.",
          )}
        </div>
      </div>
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
            : td("Usa la posizione attuale o tocca la mappa per scegliere il punto.", "Usa la posizione attuale o tocca la mappa per scegliere il punto.")}
      </p>

      <label className="campo-label">
        {td("Il tuo nome", "Il tuo nome")} <span className="campo-req">*</span>
      </label>
      <input
        id="campo-nome"
        className={"onb-input" + (campoMancante === "campo-nome" ? " campo-invalido" : "")}
        type="text"
        placeholder={td("Nome e cognome", "Nome e cognome")}
        value={nome}
        onChange={(e) => {
          setNome(e.target.value);
          if (campoMancante === "campo-nome" && e.target.value.trim()) setCampoMancante(null);
        }}
      />

      <label className="campo-label">{td("Recapito (facoltativo)", "Recapito (facoltativo)")}</label>
      <input
        className="onb-input"
        type="text"
        inputMode="tel"
        placeholder={td("Telefono o email per ricontattarti", "Telefono o email per ricontattarti")}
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
        {td("Se li inserisci, vengono mostrati nella bacheca pubblica.", "Se li inserisci, vengono mostrati nella bacheca pubblica.")}
      </p>

      {reg.elemento}

      {errore && <p className="onb-error">{errore}</p>}

      <button
        className="btn-primario"
        style={{ marginTop: 8, width: "100%", justifyContent: "center" }}
        disabled={stato === "invio" || videoInLavoro}
        onClick={invia}
      >
        {stato === "invio" ? td("Invio…", "Invio…") : videoInLavoro ? td("Attendi il video…", "Attendi il video…") : td("Invia segnalazione", "Invia segnalazione")}
      </button>
      <p className="rif-nota">
        {td("La segnalazione viene inviata e pubblicata dopo verifica.", "La segnalazione viene inviata e pubblicata dopo verifica.")}
      </p>
    </div>
  );
}
