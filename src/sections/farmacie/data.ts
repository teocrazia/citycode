import { supabase } from "@/shared/supabase/client";
import type { FarmaciaTurno } from "./types";

const COLS = "data,nome,indirizzo,cap,localita,telefono,orario,lat,lng";

/** Data odierna in fuso Europe/Rome (YYYY-MM-DD). */
function oggiRoma(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Rome",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

/** Sposta una data ISO (YYYY-MM-DD) di `delta` giorni, senza problemi di fuso/DST. */
function shiftGiorno(iso: string, delta: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d) + delta * 86400000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${dt.getUTCFullYear()}-${p(dt.getUTCMonth() + 1)}-${p(dt.getUTCDate())}`;
}

export interface FarmacieGiorno {
  chiave: "ieri" | "oggi" | "domani";
  label: string;
  data: string;
  items: FarmaciaTurno[];
}

/**
 * Farmacie di turno per ieri, oggi e domani (dalla tabella popolata dall'Edge
 * Function `farmacie-turni`, fonte Federfarma provinciale). Il turno va dalle 8:30 alle 8:30 del
 * giorno dopo, quindi «ieri» copre ancora la notte e «domani» serve per pianificare.
 * Ritorna i 3 gruppi (anche vuoti) se Supabase è configurato, [] altrimenti.
 */
export async function getFarmacieGiorni(): Promise<FarmacieGiorno[]> {
  if (!supabase) return [];
  const oggi = oggiRoma();
  const ieri = shiftGiorno(oggi, -1);
  const domani = shiftGiorno(oggi, 1);
  const { data, error } = await supabase
    .from("farmacie_turni")
    .select(COLS)
    .in("data", [ieri, oggi, domani])
    .order("nome");
  if (error) throw error;
  const righe = (data ?? []) as FarmaciaTurno[];
  const perData = (d: string) => righe.filter((r) => r.data === d);
  return [
    { chiave: "ieri", label: "Ieri", data: ieri, items: perData(ieri) },
    { chiave: "oggi", label: "Oggi", data: oggi, items: perData(oggi) },
    { chiave: "domani", label: "Domani", data: domani, items: perData(domani) },
  ];
}

/** Dato finto per anteprima in sviluppo (mai usato in produzione). */
export const MOCK_FARMACIA: FarmaciaTurno = {
  data: "",
  nome: "Farmacia Comunale Centrale",
  indirizzo: "Via degli Esempi, 1",
  cap: "00000",
  localita: "Esempiopoli",
  telefono: "0000.000000",
  orario: "dalle 8:30 fino alle 8:30 del giorno dopo",
  lat: null,
  lng: null,
};
