// Meteo della città da Open-Meteo (gratis, senza chiave, HTTPS + CORS → chiamabile dal
// frontend). Nessun backend necessario.

export interface MeteoOggi {
  tempNow: number;
  code: number;
  umidita: number;
  vento: number;
  tMin: number;
  tMax: number;
  giorni: { data: string; code: number; tMin: number; tMax: number }[];
}

// Esempiopoli — ⬅️ metti le coordinate della TUA città
const LAT = 45.0;
const LON = 9.0;

const URL =
  `https://api.open-meteo.com/v1/forecast?latitude=${LAT}&longitude=${LON}` +
  `&current=temperature_2m,weather_code,wind_speed_10m,relative_humidity_2m` +
  `&daily=weather_code,temperature_2m_max,temperature_2m_min` +
  `&timezone=Europe%2FRome&forecast_days=4`;

export async function getMeteo(): Promise<MeteoOggi | null> {
  try {
    const res = await fetch(URL);
    if (!res.ok) return null;
    const d = await res.json();
    const giorni = (d.daily?.time ?? []).map((data: string, i: number) => ({
      data,
      code: d.daily.weather_code[i],
      tMin: Math.round(d.daily.temperature_2m_min[i]),
      tMax: Math.round(d.daily.temperature_2m_max[i]),
    }));
    return {
      tempNow: Math.round(d.current.temperature_2m),
      code: d.current.weather_code,
      umidita: d.current.relative_humidity_2m,
      vento: Math.round(d.current.wind_speed_10m),
      tMin: giorni[0]?.tMin ?? Math.round(d.current.temperature_2m),
      tMax: giorni[0]?.tMax ?? Math.round(d.current.temperature_2m),
      giorni,
    };
  } catch {
    return null;
  }
}

/** Codice meteo WMO → emoji + descrizione (it). */
export function meteoIcona(code: number): { icona: string; testo: string } {
  if (code === 0) return { icona: "☀️", testo: "Sereno" };
  if (code === 1) return { icona: "🌤️", testo: "Poco nuvoloso" };
  if (code === 2) return { icona: "⛅", testo: "Parz. nuvoloso" };
  if (code === 3) return { icona: "☁️", testo: "Coperto" };
  if (code === 45 || code === 48) return { icona: "🌫️", testo: "Nebbia" };
  if (code >= 51 && code <= 57) return { icona: "🌦️", testo: "Pioviggine" };
  if (code >= 61 && code <= 67) return { icona: "🌧️", testo: "Pioggia" };
  if (code >= 71 && code <= 77) return { icona: "🌨️", testo: "Neve" };
  if (code >= 80 && code <= 82) return { icona: "🌦️", testo: "Rovesci" };
  if (code === 85 || code === 86) return { icona: "🌨️", testo: "Rovesci di neve" };
  if (code >= 95) return { icona: "⛈️", testo: "Temporale" };
  return { icona: "🌡️", testo: "—" };
}

/** "2026-06-20" → "Sab" (abbreviato it). */
export function giornoBreve(iso: string): string {
  const g = new Date(`${iso}T12:00:00Z`).toLocaleDateString("it-IT", { weekday: "short", timeZone: "UTC" });
  return g.charAt(0).toUpperCase() + g.slice(1, 3);
}
