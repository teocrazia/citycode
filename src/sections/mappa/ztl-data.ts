// Varchi ZTL/Area Pedonale di Esempiopoli (telecamere controllo accessi).
// DATI D'ESEMPIO — sostituisci con i varchi della tua città (nell'app originale la fonte
// era la mappa pubblica del gestore locale, riportata su Google MyMaps).

export interface VarcoZtl { nome: string; lat: number; lng: number; soloUscita: boolean; }

export const VARCHI_ZTL: VarcoZtl[] = [
  { nome: "ZP1", lat: 45.0012, lng: 9.0005, soloUscita: false },
  { nome: "ZP2", lat: 45.0004, lng: 9.0014, soloUscita: false },
  { nome: "ZF3 - SOLO USCITA", lat: 44.9996, lng: 8.9991, soloUscita: true },
];
