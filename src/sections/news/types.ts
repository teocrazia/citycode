export interface News {
  id: string;
  titolo: string;
  riassunto: string;
  categoria: string | null;
  fonte: string;
  url: string;
  image_url: string | null;
  pubblicato_il: string | null;
  created_at: string;
}
