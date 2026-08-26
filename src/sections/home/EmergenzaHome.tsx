import { useEffect, useState } from "react";
import { supabase } from "@/shared/supabase/client";

type Livello = "emergenza" | "avviso";
interface Avviso {
  id: string;
  messaggio: string;
  link: string | null;
  livello: Livello;
}

/**
 * Suona una breve SIRENA a due toni (Web Audio, nessun file da hostare). Best-effort: se l'autoplay
 * è bloccato dal browser, riprova al primo tocco dell'utente.
 */
function suonaSirena() {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const play = () => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sawtooth";
      osc.connect(gain);
      gain.connect(ctx.destination);
      const t0 = ctx.currentTime;
      const dur = 2.4;
      // due toni alternati (sirena)
      for (let i = 0; i < 6; i++) osc.frequency.setValueAtTime(i % 2 ? 900 : 600, t0 + i * 0.4);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(0.22, t0 + 0.05);
      gain.gain.setValueAtTime(0.22, t0 + dur - 0.2);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.start(t0);
      osc.stop(t0 + dur);
    };
    if (ctx.state === "suspended") {
      ctx.resume().then(play).catch(() => {
        const once = () => { ctx.resume().then(play).catch(() => {}); };
        window.addEventListener("pointerdown", once, { once: true });
      });
    } else {
      play();
    }
  } catch { /* ignora: la sirena è un extra */ }
}

/** Banner Home per avvisi a tutta la cittadinanza: 🚨 emergenza (rosso + sirena) o 📢 avviso (verde). */
export function EmergenzaHome() {
  const [a, setA] = useState<Avviso | null>(null);

  useEffect(() => {
    let vivo = true;
    if (!supabase) return;
    supabase
      .from("emergenze")
      .select("id,messaggio,link,livello")
      .eq("attivo", true)
      .order("created_at", { ascending: false })
      .limit(1)
      .then(({ data }) => {
        if (!vivo) return;
        const av = (data?.[0] as Avviso) ?? null;
        setA(av);
        // sirena solo per l'emergenza e una sola volta per sessione (per lo stesso avviso)
        if (av && av.livello === "emergenza") {
          const key = "sirena-" + av.id;
          if (!sessionStorage.getItem(key)) {
            sessionStorage.setItem(key, "1");
            suonaSirena();
          }
        }
      });
    return () => { vivo = false; };
  }, []);

  if (!a) return null;

  const emerg = a.livello === "emergenza";
  const cls = emerg ? "emergenza-banner" : "avviso-banner";
  const contenuto = (
    <>
      <span className="emergenza-ic" aria-hidden>{emerg ? "🚨" : "📢"}</span>
      <span className="emergenza-txt">
        <strong>{emerg ? "Emergenza" : "Avviso"}</strong> — {a.messaggio}
        {a.link && <span className="emergenza-cta">Dettagli →</span>}
      </span>
    </>
  );

  return a.link ? (
    <a className={cls} href={a.link} target="_blank" rel="noreferrer" role="alert">
      {contenuto}
    </a>
  ) : (
    <div className={cls} role="alert">{contenuto}</div>
  );
}
