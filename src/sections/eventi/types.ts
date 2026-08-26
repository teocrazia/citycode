export interface Evento {
  id: string;
  titolo: string;
  descrizione: string | null;
  luogo: string | null;
  inizio: string | null;
  fine: string | null;
  fonte: string;
  url: string | null;
  image_url: string | null;
}
