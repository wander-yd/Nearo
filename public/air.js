// The weather and the time of day that someone chose for their room. The same on all their devices: the newest choice
// counts, so each one says when it was made. Used by the page and the server.
export const airChoices = { weather: ['clear', 'rain', 'snow'], time: ['auto', 'day', 'evening', 'night'] };

export function cleanAir(air, now) {
  if (!Object.entries(airChoices).every(([part, choices]) => choices.includes(air?.[part]))) return null;
  if (!Number.isSafeInteger(air.at) || air.at <= 0) return null;
  return { weather: air.weather, time: air.time, at: Math.min(air.at, now) };
}
