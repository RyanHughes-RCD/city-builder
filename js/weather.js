// Real-time weather and day/night, from the phone's clock. Deterministic per day so it
// can be forecast (Observatory) and nudged (Weather Vane).
import { mulberry32, dayKey, weightedPick } from './util.js';

export const WEATHER = {
  sun: { name: 'Sunny', icon: '☀️', happy: 3 },
  cloud: { name: 'Cloudy', icon: '⛅', happy: 0 },
  rain: { name: 'Rain', icon: '🌧️', happy: -2 },
  storm: { name: 'Thunderstorm', icon: '⛈️', happy: -4 },
  snow: { name: 'Snow', icon: '🌨️', happy: 2 },
  fog: { name: 'Fog', icon: '🌫️', happy: -1 },
  breeze: { name: 'Breezy', icon: '🍃', happy: 1 },
  showers: { name: 'Sun showers', icon: '🌦️', happy: 0 },
  rainbow: { name: 'Rainbow', icon: '🌈', happy: 8, rare: true },
  aurora: { name: 'Aurora', icon: '🌌', happy: 8, rare: true },
  meteor: { name: 'Shooting stars', icon: '🌠', happy: 6, rare: true },
};

function baseOdds(month) {
  // month 0-11. Gentle seasons for a temperate small town. Winter still snows a lot,
  // but most days are something else.
  if (month === 11 || month <= 1) return { sun: 20, cloud: 20, rain: 9, showers: 3, storm: 1, snow: 24, fog: 13, breeze: 10 };
  if (month <= 4) return { sun: 28, cloud: 20, rain: 18, showers: 10, storm: 4, snow: 1, fog: 7, breeze: 12 };
  if (month <= 7) return { sun: 48, cloud: 14, rain: 9, showers: 9, storm: 8, snow: 0, fog: 2, breeze: 10 };
  return { sun: 24, cloud: 24, rain: 18, showers: 5, storm: 4, snow: 2, fog: 10, breeze: 13 };
}

// Weather for a 4-hour block. nudges = { [dayKey]: 'sun'|'rain'|'snow' }
export function weatherAt(t, nudges = {}) {
  const d = new Date(t);
  const dk = dayKey(t);
  const block = Math.floor(d.getHours() / 4);
  const odds = baseOdds(d.getMonth());
  const n = nudges[dk];
  if (n && odds[n] !== undefined) odds[n] += 40;
  const dayRng = mulberry32(dk * 7 + 11);
  const dayMain = weightedPick(dayRng, odds);
  const rng = mulberry32(dk * 31 + block * 977 + 5);
  let w = rng() < 0.5 ? dayMain : weightedPick(rng, odds);
  const night = d.getHours() >= 20 || d.getHours() < 5;
  const r = rng();
  // Rare weather
  if ((w === 'sun' || w === 'cloud' || w === 'showers') && !night && r < 0.06 && block > 0) {
    const prev = mulberry32(dk * 31 + (block - 1) * 977 + 5);
    if (prev() >= 0.5) w = 'rainbow';
  }
  if (night && (w === 'snow' || w === 'cloud' || w === 'fog') && d.getMonth() >= 10 || night && d.getMonth() <= 2) {
    if (r > 0.96) w = 'aurora';
  }
  if (night && w === 'showers') w = 'rain';
  if (night && w === 'sun') w = r > 0.93 ? 'meteor' : 'clear';
  return w;
}
WEATHER.clear = { name: 'Clear night', icon: '🌙', happy: 1 };

export function forecastDay(t, nudges) {
  // Main weather for the day containing t (sampled at midday).
  const d = new Date(t); d.setHours(12, 0, 0, 0);
  return weatherAt(d.getTime(), nudges);
}

// Daylight 0 (night) .. 1 (day), with dawn/dusk ramps. Season shifts the times a little.
export function daylight(t) {
  const d = new Date(t);
  const h = d.getHours() + d.getMinutes() / 60;
  const m = d.getMonth();
  const winter = Math.cos(((m + 0.5) / 12) * Math.PI * 2); // 1 in Jan, -1 in Jul
  const rise = 6.5 + winter * 1.0, set = 18.5 - winter * 1.5;
  if (h < rise - 1) return 0;
  if (h < rise + 1) return (h - (rise - 1)) / 2;
  // evenings: a quick dusk to a soft blue, then a slow fade to full dark at 11 pm
  if (h >= 23) return 0;
  if (h > set + 1) return 0.55 * (1 - (h - (set + 1)) / (23 - (set + 1)));
  if (h > set - 1) return 1 - 0.45 * (h - (set - 1)) / 2;
  return 1;
}

export function isEvening(t) { const h = new Date(t).getHours(); return h >= 17 && h < 23; }
export function isNight(t) { const h = new Date(t).getHours(); return h >= 20 || h < 5; }
export function isWeekend(t) { const d = new Date(t).getDay(); return d === 0 || d === 6; }
