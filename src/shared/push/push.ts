import { supabase } from "@/shared/supabase/client";
import type { Zona, Utenza } from "@/sections/rifiuti/types";

// Promemoria rifiuti via Web Push. La chiave pubblica VAPID arriva dalle env (build-time).
const VAPID_PUBLIC = import.meta.env.VITE_VAPID_PUBLIC as string | undefined;
const SUPA = import.meta.env.VITE_SUPABASE_URL as string | undefined;

/** Le iscrizioni push si salvano via Edge Function (service role): la anon key non passa l'RLS in scrittura. */
export async function postIscrizione(payload: Record<string, unknown>): Promise<void> {
  const r = await fetch(`${SUPA}/functions/v1/push-iscrivi`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.ok) throw new Error(d.error ?? "Iscrizione non riuscita.");
}

/** Il device supporta le notifiche push? (su iOS: solo da PWA installata, iOS 16.4+). */
export function pushSupportato(): boolean {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window &&
    Boolean(VAPID_PUBLIC) &&
    Boolean(supabase)
  );
}

/** È già attiva un'iscrizione push su questo device? */
export async function pushAttivo(): Promise<boolean> {
  if (!pushSupportato()) return false;
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  return Boolean(sub);
}

function b64ToUint8(base64: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (base64.length % 4)) % 4);
  const b64 = (base64 + pad).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function datiSub(sub: PushSubscription): { endpoint: string; p256dh: string; auth: string } {
  const json = sub.toJSON();
  return {
    endpoint: sub.endpoint,
    p256dh: json.keys?.p256dh ?? "",
    auth: json.keys?.auth ?? "",
  };
}

/** Chiede il consenso e restituisce la PushSubscription del device (endpoint + chiavi). */
export async function ottieniSubscription(): Promise<{ endpoint: string; p256dh: string; auth: string }> {
  if (!pushSupportato()) throw new Error("Notifiche non supportate su questo dispositivo.");
  const perm = await Notification.requestPermission();
  if (perm !== "granted") throw new Error("Permesso notifiche negato.");
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: b64ToUint8(VAPID_PUBLIC as string),
    });
  }
  return datiSub(sub);
}

/** Chiede il consenso, si iscrive al push e salva l'iscrizione (zona/utenza) via Edge Function. */
export async function attivaPromemoria(zona: Zona, utenza: Utenza): Promise<void> {
  const sub = await ottieniSubscription();
  await postIscrizione({ tipo: "rifiuti", op: "on", ...sub, zona, utenza });
}

/** Disattiva i promemoria: annulla l'iscrizione e rimuove la riga. */
export async function disattivaPromemoria(): Promise<void> {
  if (!pushSupportato()) return;
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  if (!sub) return;
  const { endpoint } = datiSub(sub);
  await sub.unsubscribe();
  await postIscrizione({ tipo: "rifiuti", op: "off", endpoint });
}

/**
 * Attiva le notifiche sui cambi di stato delle PROPRIE segnalazioni/annunci.
 * Chiede il consenso, ottiene la PushSubscription del device e la lega all'ACCOUNT
 * (la Edge Function verifica il JWT per ricavare lo user_id). Non tocca i promemoria rifiuti
 * (condividono lo stesso endpoint del device).
 */
export async function attivaNotificheStato(): Promise<void> {
  if (!supabase) throw new Error("Servizio non disponibile.");
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Devi aver effettuato l'accesso.");
  const sub = await ottieniSubscription();
  await postIscrizione({ tipo: "segnalazioni", op: "on", access_token: token, ...sub });
}

/** Attiva le notifiche push per le allerte di Protezione Civile (zona della città). */
export async function attivaAllerte(): Promise<void> {
  const sub = await ottieniSubscription();
  await postIscrizione({ tipo: "allerte", op: "on", ...sub });
}

/** Disattiva le notifiche allerte per questo dispositivo. */
export async function disattivaAllerte(): Promise<void> {
  if (!pushSupportato()) return;
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  if (!sub) return;
  const { endpoint } = datiSub(sub);
  await postIscrizione({ tipo: "allerte", op: "off", endpoint });
}
