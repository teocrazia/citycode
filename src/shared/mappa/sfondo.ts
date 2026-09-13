import L from "leaflet";

/**
 * Sfondo cartografico di TUTTE le mappe dell'app, in un solo punto.
 *
 * Fino a settembre 2026 era CARTO (light_all), copiato in 10 file. CARTO ha iniziato a servire
 * le tile con la scritta «API KEY REQUIRED» stampata dentro l'immagine, lato server: tutte le
 * mappe sono diventate illeggibili insieme. Ora si usa OpenStreetMap, che non richiede chiavi.
 *
 * Policy d'uso delle tile OSM: attribuzione obbligatoria e niente scaricamenti massivi. Se il
 * traffico dell'app cresce molto, si passa a un fornitore con chiave cambiando SOLO qui.
 */
const URL_TILE = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTRIBUZIONE = '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

export function aggiungiSfondo(map: L.Map): L.TileLayer {
  return L.tileLayer(URL_TILE, { attribution: ATTRIBUZIONE, maxZoom: 19 }).addTo(map);
}
