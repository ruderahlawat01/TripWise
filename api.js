// API helpers for TripWise (Geocoding, Weather, Currency, Comparison)

const FALLBACK_RATES_FROM_EUR = {
  EUR: 1,
  USD: 1.09,
  GBP: 0.85,
  INR: 91.5,
};

export async function searchCities(query, signal) {
  const url =
    "https://geocoding-api.open-meteo.com/v1/search?name=" +
    encodeURIComponent(query) +
    "&count=5&language=en&format=json";

  const res = await fetch(url, { signal });
  if (!res.ok) {
    throw new Error("Could not search cities");
  }

  const data = await res.json();
  return data.results || [];
}

export async function getWeather(lat, lon, timezone = "auto") {
  const url =
    "https://api.open-meteo.com/v1/forecast?latitude=" +
    lat +
    "&longitude=" +
    lon +
    "&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m" +
    "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset" +
    "&timezone=" +
    encodeURIComponent(timezone);

  const res = await fetch(url);
  if (!res.ok) {
    throw new Error("Could not load weather");
  }

  return res.json();
}

export async function getExchangeRate(from, to) {
  const url = `https://open.er-api.com/v6/latest/${encodeURIComponent(from)}`;

  try {
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }

    const data = await res.json();
    if (!data.rates || typeof data.rates[to] !== "number") {
      throw new Error("Currency not found");
    }

    return {
      rates: { [to]: data.rates[to] },
      date: data.time_last_update_utc ? data.time_last_update_utc.slice(0, 16) : "live",
      source: "live",
    };
  } catch (err) {
    // Fallback via EUR if browser CORS or network blocks the live API
    const fromInEur = FALLBACK_RATES_FROM_EUR[from];
    const toInEur = FALLBACK_RATES_FROM_EUR[to];
    if (fromInEur && toInEur) {
      const approxRate = toInEur / fromInEur;
      return {
        rates: { [to]: Number(approxRate.toFixed(4)) },
        date: "offline fallback",
        source: "fallback",
      };
    }

    throw new Error("Could not fetch exchange rate (CORS or network error)");
  }
}

export async function compareTwoCities(cityA, cityB) {
  const [resA, resB] = await Promise.allSettled([
    getWeather(cityA.latitude, cityA.longitude, cityA.timezone || "auto"),
    getWeather(cityB.latitude, cityB.longitude, cityB.timezone || "auto"),
  ]);

  return {
    cityA: {
      city: cityA,
      weather: resA.status === "fulfilled" ? resA.value : null,
      error: resA.status === "rejected" ? resA.reason.message : "",
    },
    cityB: {
      city: cityB,
      weather: resB.status === "fulfilled" ? resB.value : null,
      error: resB.status === "rejected" ? resB.reason.message : "",
    },
  };
}