import { searchCities, getWeather, getExchangeRate, compareTwoCities } from "./api.js";
import { debounce, getWeatherText, getDayName } from "./utils.js";

const STORAGE_KEY = "tripwise_data_v1";

const state = {
  view: "dashboard",
  selectedCity: null,
  weather: null,
  searchResults: [],
  currency: {
    amount: 1000,
    from: "INR",
    to: "EUR",
    rate: null,
    converted: null,
    updatedAt: "",
    error: "",
    loading: false,
  },
  budgetTotal: 50000,
  activities: [],
  filters: {
    date: "all",
    category: "all",
  },
  editingActivityId: null,
  savedTrips: [],
  activeTripId: null,
  favorites: [],
  toast: "",
};

let searchController = null;
let toastTimer = null;

const searchForm = document.getElementById("search-form");
const searchInput = document.getElementById("search-input");
const resultsSection = document.getElementById("search-results-section");
const resultsContainer = document.getElementById("search-results-container");
const weatherContainer = document.getElementById("current-weather-container");
const forecastContainer = document.getElementById("forecast-container");
const budgetContainer = document.getElementById("budget-container");
const itineraryContainer = document.getElementById("itinerary-container");
const previewContainer = document.getElementById("itinerary-preview-container");
const tripsContainer = document.getElementById("trips-container");
const compareContainer = document.getElementById("compare-container");
const settingsContainer = document.getElementById("settings-container");
const destinationHeading = document.getElementById("destination-heading");
const destinationMeta = document.getElementById("destination-meta");
const destinationBadge = document.getElementById("selected-destination-badge");
const loadingPill = document.getElementById("global-loading");
const notificationArea = document.getElementById("notification-area");

function showToast(msg, durationMs = 3000) {
  state.toast = msg;
  notificationArea.innerHTML = msg ? `<div class="panel">${msg}</div>` : "";

  if (toastTimer) clearTimeout(toastTimer);
  if (msg) {
    toastTimer = setTimeout(() => {
      state.toast = "";
      notificationArea.innerHTML = "";
    }, durationMs);
  }
}

function saveToStorage() {
  try {
    const payload = {
      budgetTotal: state.budgetTotal,
      activities: state.activities,
      savedTrips: state.savedTrips,
      activeTripId: state.activeTripId,
      favorites: state.favorites,
      currencyFrom: state.currency.from,
      currencyTo: state.currency.to,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch (err) {
    showToast("Could not save data to LocalStorage.");
  }
}

function loadFromStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;

    const parsed = JSON.parse(raw);
    if (typeof parsed.budgetTotal === "number" && parsed.budgetTotal >= 0) {
      state.budgetTotal = parsed.budgetTotal;
    }
    if (Array.isArray(parsed.activities)) state.activities = parsed.activities;
    if (Array.isArray(parsed.savedTrips)) state.savedTrips = parsed.savedTrips;
    if (Array.isArray(parsed.favorites)) state.favorites = parsed.favorites;
    if (parsed.currencyFrom) state.currency.from = parsed.currencyFrom;
    if (parsed.currencyTo) state.currency.to = parsed.currencyTo;
    state.activeTripId = parsed.activeTripId || null;
  } catch (err) {
    localStorage.removeItem(STORAGE_KEY);
    showToast("Saved data was corrupted, so I reset it safely.");
  }
}

function setLoading(isLoading) {
  loadingPill.hidden = !isLoading;
}

function setView(nextView) {
  state.view = nextView;

  document.querySelectorAll(".view").forEach((section) => {
    const isMatch = section.id === `view-${nextView}`;
    section.hidden = !isMatch;
    section.classList.toggle("is-active", isMatch);
  });

  document.querySelectorAll("[data-view]").forEach((btn) => {
    btn.classList.toggle("is-active", btn.dataset.view === nextView);
  });
}

function toMinutes(hhmm) {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

function findOverlap(candidate, ignoreId = null) {
  const startA = toMinutes(candidate.startTime);
  const endA = toMinutes(candidate.endTime);

  return state.activities.find((act) => {
    if (act.id === ignoreId) return false;
    if (act.date !== candidate.date) return false;
    const startB = toMinutes(act.startTime);
    const endB = toMinutes(act.endTime);
    return startA < endB && endA > startB;
  });
}

function getBudgetStats() {
  const spent = state.activities.reduce((sum, a) => sum + Number(a.cost || 0), 0);
  const remaining = state.budgetTotal - spent;
  const uniqueDates = new Set(state.activities.map((a) => a.date));
  const dayCount = Math.max(uniqueDates.size, 1);
  const dailyAvg = spent / dayCount;
  const percentUsed = state.budgetTotal > 0 ? (spent / state.budgetTotal) * 100 : 0;

  return { spent, remaining, dailyAvg, percentUsed };
}

function renderSearchResults() {
  resultsContainer.innerHTML = "";

  if (state.searchResults.length === 0) {
    resultsContainer.innerHTML = "<p>No matching cities found.</p>";
    return;
  }

  state.searchResults.forEach((city, index) => {
    const card = document.createElement("div");
    card.className = "panel";
    card.style.marginBottom = "0.5rem";

    const title = document.createElement("strong");
    title.textContent = `${city.name}, ${city.country || ""}`;

    const meta = document.createElement("p");
    meta.textContent = `${city.admin1 || "Region N/A"} · Lat ${city.latitude}, Lon ${city.longitude}`;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = "Select City";
    btn.dataset.cityIndex = String(index);

    card.append(title, meta, btn);
    resultsContainer.appendChild(card);
  });
}

async function runSearch(rawQuery) {
  const query = rawQuery.trim();

  if (query.length < 2) {
    resultsSection.hidden = true;
    resultsContainer.innerHTML = "<p>Type at least 2 letters to search.</p>";
    return;
  }

  if (searchController) searchController.abort();
  searchController = new AbortController();

  resultsSection.hidden = false;
  resultsContainer.innerHTML = "<p>Searching destinations...</p>";
  setLoading(true);

  try {
    state.searchResults = await searchCities(query, searchController.signal);
    renderSearchResults();
  } catch (err) {
    if (err.name === "AbortError") return;
    resultsContainer.innerHTML = `<p>Error: ${err.message}</p>`;
  } finally {
    setLoading(false);
  }
}

const debouncedSearch = debounce((value) => runSearch(value), 400);

function renderWeather() {
  if (!state.selectedCity || !state.weather) {
    weatherContainer.innerHTML = "<p>No destination selected yet.</p>";
    forecastContainer.innerHTML = "";
    return;
  }

  const city = state.selectedCity;
  const current = state.weather.current;
  const daily = state.weather.daily;

  destinationHeading.textContent = `${city.name}, ${city.country || ""}`;
  destinationMeta.textContent = `Timezone: ${city.timezone || "auto"} · Lat: ${city.latitude} · Lon: ${city.longitude}`;
  destinationBadge.textContent = city.name;

  weatherContainer.innerHTML = `
    <p><strong>Temperature:</strong> ${current.temperature_2m}°C</p>
    <p><strong>Condition:</strong> ${getWeatherText(current.weather_code)}</p>
    <p><strong>Humidity:</strong> ${current.relative_humidity_2m}%</p>
    <p><strong>Wind:</strong> ${current.wind_speed_10m} km/h</p>
  `;

  forecastContainer.innerHTML = "";
  daily.time.forEach((dateStr, i) => {
    const card = document.createElement("div");
    card.className = "panel forecast-card";
    card.innerHTML = `
      <strong>${getDayName(dateStr)}</strong>
      <p>${getWeatherText(daily.weather_code[i])}</p>
      <p>Max: ${daily.temperature_2m_max[i]}°C</p>
      <p>Min: ${daily.temperature_2m_min[i]}°C</p>
      <p>Rain: ${daily.precipitation_probability_max[i] ?? 0}%</p>
    `;
    forecastContainer.appendChild(card);
  });
}

function renderCurrencyAndBudget() {
  const c = state.currency;
  const stats = getBudgetStats();

  budgetContainer.innerHTML = `
    <div class="panel" style="margin-bottom: 0.75rem;">
      <strong>Budget Summary</strong>
      <p>Total: ${state.budgetTotal} | Spent: ${stats.spent} | Remaining: ${stats.remaining}</p>
      <p>Daily Avg: ${stats.dailyAvg.toFixed(0)} | Used: ${stats.percentUsed.toFixed(1)}%</p>
      <form id="budget-total-form" style="display:flex; gap:0.5rem; flex-wrap:wrap;">
        <input id="budget-total-input" type="number" min="0" value="${state.budgetTotal}" />
        <button type="submit">Update Budget</button>
      </form>
    </div>

    <form id="currency-form" style="display: grid; gap: 0.5rem;">
      <label>Amount <input id="currency-amount" type="number" step="any" value="${c.amount}" /></label>
      <div style="display: flex; gap: 0.5rem; flex-wrap:wrap;">
        <select id="currency-from">
          <option value="INR" ${c.from === "INR" ? "selected" : ""}>INR</option>
          <option value="USD" ${c.from === "USD" ? "selected" : ""}>USD</option>
          <option value="EUR" ${c.from === "EUR" ? "selected" : ""}>EUR</option>
          <option value="GBP" ${c.from === "GBP" ? "selected" : ""}>GBP</option>
        </select>
        <select id="currency-to">
          <option value="EUR" ${c.to === "EUR" ? "selected" : ""}>EUR</option>
          <option value="INR" ${c.to === "INR" ? "selected" : ""}>INR</option>
          <option value="USD" ${c.to === "USD" ? "selected" : ""}>USD</option>
          <option value="GBP" ${c.to === "GBP" ? "selected" : ""}>GBP</option>
        </select>
      </div>
      <button id="convert-btn" type="submit" ${c.loading ? "disabled" : ""}>
        ${c.loading ? "Converting..." : "Convert"}
      </button>
    </form>

    <div id="currency-result" style="margin-top: 0.75rem;">
      ${c.error ? `<p style="color: crimson;">${c.error}</p>` : ""}
      ${
        c.converted !== null && !c.error
          ? `<p><strong>Converted:</strong> ${c.converted.toFixed(2)} ${c.to} (Rate: ${c.rate}, ${c.updatedAt})</p>`
          : ""
      }
    </div>
  `;
}

function renderItinerary() {
  const editing = state.activities.find((a) => a.id === state.editingActivityId) || null;
  const dates = ["all", ...new Set(state.activities.map((a) => a.date))];

  const filtered = state.activities
    .filter((a) => state.filters.date === "all" || a.date === state.filters.date)
    .filter((a) => state.filters.category === "all" || a.category === state.filters.category)
    .sort((a, b) => toMinutes(a.startTime) - toMinutes(b.startTime));

  const dayCost = filtered.reduce((sum, a) => sum + Number(a.cost || 0), 0);

  itineraryContainer.innerHTML = `
    <form id="activity-form" class="panel" style="display:grid; gap:0.5rem; margin-bottom:0.75rem;">
      <strong>${editing ? "Edit Activity" : "Add Activity"}</strong>
      <input id="act-title" type="text" placeholder="Title (e.g., Eiffel Tower)" value="${editing ? editing.title : ""}" required />
      <input id="act-location" type="text" placeholder="Location" value="${editing ? editing.location : ""}" required />
      <div style="display:flex; gap:0.5rem; flex-wrap:wrap;">
        <input id="act-date" type="date" value="${editing ? editing.date : "2026-05-10"}" required />
        <input id="act-start" type="time" value="${editing ? editing.startTime : "10:00"}" required />
        <input id="act-end" type="time" value="${editing ? editing.endTime : "12:00"}" required />
        <select id="act-category">
          ${["Sightseeing", "Food", "Shopping", "Adventure", "Transport", "Hotel", "Other"]
            .map((cat) => `<option value="${cat}" ${editing && editing.category === cat ? "selected" : ""}>${cat}</option>`)
            .join("")}
        </select>
        <input id="act-cost" type="number" min="0" placeholder="Cost" value="${editing ? editing.cost : 0}" />
      </div>
      <div style="display:flex; gap:0.5rem; flex-wrap:wrap;">
        <button type="submit">${editing ? "Save Changes" : "Add Activity"}</button>
        ${editing ? `<button type="button" id="cancel-edit-btn">Cancel</button>` : ""}
      </div>
    </form>

    <div style="display:flex; gap:0.5rem; margin-bottom:0.75rem; flex-wrap:wrap;">
      <select id="filter-date">
        ${dates.map((d) => `<option value="${d}" ${state.filters.date === d ? "selected" : ""}>${d === "all" ? "All Dates" : d}</option>`).join("")}
      </select>
      <select id="filter-category">
        ${["all", "Sightseeing", "Food", "Shopping", "Adventure", "Transport", "Hotel", "Other"]
          .map((c) => `<option value="${c}" ${state.filters.category === c ? "selected" : ""}>${c === "all" ? "All Categories" : c}</option>`)
          .join("")}
      </select>
      <span>Showing ${filtered.length} activities · Total: ${dayCost}</span>
    </div>

    <div id="activity-list">
      ${
        filtered.length === 0
          ? "<p>No activities added yet. Add one above to see it here.</p>"
          : filtered
              .map(
                (a) => `
                  <div class="panel" style="margin-bottom:0.5rem;">
                    <strong>${a.title}</strong> (${a.category}) — ${a.date} ${a.startTime}–${a.endTime}
                    <p>${a.location} · Cost: ${a.cost}</p>
                    <button type="button" data-edit-id="${a.id}">Edit</button>
                    <button type="button" data-delete-id="${a.id}">Delete</button>
                  </div>
                `
              )
              .join("")
      }
    </div>
  `;

  previewContainer.innerHTML = `<p>Activities saved: <strong>${state.activities.length}</strong> · Filtered cost: <strong>${dayCost}</strong></p>`;
}

function renderSavedTrips() {
  tripsContainer.innerHTML = `
    <form id="save-trip-form" class="panel" style="display:flex; gap:0.5rem; flex-wrap:wrap; margin-bottom:0.75rem;">
      <input id="trip-name" type="text" placeholder="Trip name (e.g., Paris Spring)" required />
      <input id="trip-start" type="date" value="2026-05-10" required />
      <input id="trip-end" type="date" value="2026-05-15" required />
      <button type="submit">Save Current Trip</button>
    </form>
    ${
      state.savedTrips.length === 0
        ? "<p>You have not saved any trips yet.</p>"
        : state.savedTrips
            .map(
              (t) => `
                <div class="panel" style="margin-bottom:0.5rem;">
                  <strong>${t.name}</strong> (${t.startDate} to ${t.endDate})
                  <p>City: ${t.cityName || "None"} · Activities: ${t.activities.length} · Budget: ${t.budgetTotal}</p>
                  <button type="button" data-open-trip="${t.id}">Open</button>
                  <button type="button" data-dup-trip="${t.id}">Duplicate</button>
                  <button type="button" data-del-trip="${t.id}">Delete</button>
                </div>
              `
            )
            .join("")
    }
  `;
}

function renderCompare(result = null) {
  compareContainer.innerHTML = `
    <form id="compare-form" class="panel" style="display:flex; gap:0.5rem; flex-wrap:wrap; margin-bottom:0.75rem;">
      <input id="compare-city-a" type="text" placeholder="First city (e.g., Paris)" required />
      <input id="compare-city-b" type="text" placeholder="Second city (e.g., London)" required />
      <button type="submit">Compare</button>
    </form>
    <div style="margin-bottom:0.75rem; display:flex; gap:0.5rem; flex-wrap:wrap;">
      <button type="button" id="fav-current-btn">Save Current City to Favourites</button>
      <button type="button" id="export-trip-btn">Export Trip JSON</button>
      <button type="button" id="print-btn">Print Itinerary</button>
    </div>
    <p><strong>Favourites:</strong> ${state.favorites.length ? state.favorites.join(", ") : "None yet"}</p>
    <div id="compare-cards" style="display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:0.75rem;"></div>
  `;

  if (!result) return;
  const cardsEl = document.getElementById("compare-cards");

  [result.cityA, result.cityB].forEach((item) => {
    const card = document.createElement("div");
    card.className = "panel";
    if (item.error || !item.weather) {
      card.innerHTML = `<strong>${item.city.name}</strong><p style="color:crimson;">Failed: ${item.error || "No data"}</p>`;
    } else {
      const c = item.weather.current;
      card.innerHTML = `
        <strong>${item.city.name}, ${item.city.country || ""}</strong>
        <p>Temp: ${c.temperature_2m}°C · ${getWeatherText(c.weather_code)}</p>
        <p>Humidity: ${c.relative_humidity_2m}% · Wind: ${c.wind_speed_10m} km/h</p>
        <p>Timezone: ${item.city.timezone || "auto"}</p>
      `;
    }
    cardsEl.appendChild(card);
  });
}

function renderSettings() {
  if (!settingsContainer) return;

  settingsContainer.innerHTML = `
    <div class="panel" style="display:grid; gap:0.75rem; max-width:520px;">
      <div>
        <strong>Default Currency Pair</strong>
        <div style="display:flex; gap:0.5rem; margin-top:0.4rem;">
          <select id="settings-from">
            ${["INR", "USD", "EUR", "GBP"].map((code) => `<option value="${code}" ${state.currency.from === code ? "selected" : ""}>${code}</option>`).join("")}
          </select>
          <select id="settings-to">
            ${["EUR", "INR", "USD", "GBP"].map((code) => `<option value="${code}" ${state.currency.to === code ? "selected" : ""}>${code}</option>`).join("")}
          </select>
          <button type="button" id="save-currency-pref-btn">Save</button>
        </div>
      </div>

      <div>
        <strong>Storage Management</strong>
        <p>Clears saved trips, activities, budget, and favourites from LocalStorage.</p>
        <button type="button" id="clear-storage-btn">Clear Saved Data</button>
      </div>
    </div>
  `;
}

async function selectCity(city) {
  state.selectedCity = city;
  resultsSection.hidden = true;
  setView("dashboard");
  weatherContainer.innerHTML = "<p>Loading weather...</p>";
  forecastContainer.innerHTML = "<p>Loading forecast...</p>";
  setLoading(true);

  try {
    state.weather = await getWeather(city.latitude, city.longitude, city.timezone || "auto");
    renderWeather();
  } catch (err) {
    weatherContainer.innerHTML = `<p>Weather failed: ${err.message}</p>`;
  } finally {
    setLoading(false);
  }
}

searchForm.addEventListener("submit", (e) => {
  e.preventDefault();
  runSearch(searchInput.value);
});

searchInput.addEventListener("input", (e) => debouncedSearch(e.target.value));

document.addEventListener("change", (e) => {
  if (e.target.id === "filter-date") {
    state.filters.date = e.target.value;
    renderItinerary();
  }
  if (e.target.id === "filter-category") {
    state.filters.category = e.target.value;
    renderItinerary();
  }
});

document.addEventListener("submit", async (e) => {
  if (e.target.id === "budget-total-form") {
    e.preventDefault();
    const val = Number(document.getElementById("budget-total-input").value);
    if (Number.isNaN(val) || val < 0) return showToast("Budget must be 0 or more.");
    state.budgetTotal = val;
    saveToStorage();
    renderCurrencyAndBudget();
    showToast("Budget updated.");
  }

  if (e.target.id === "currency-form") {
    e.preventDefault();
    const amountRaw = document.getElementById("currency-amount").value.trim();
    const from = document.getElementById("currency-from").value;
    const to = document.getElementById("currency-to").value;
    const amount = Number(amountRaw);

    if (!amountRaw || Number.isNaN(amount) || amount <= 0 || from === to) {
      state.currency.error = "Enter a valid positive amount and two different currencies.";
      renderCurrencyAndBudget();
      return;
    }

    state.currency.amount = amount;
    state.currency.from = from;
    state.currency.to = to;
    state.currency.error = "";
    state.currency.loading = true;
    renderCurrencyAndBudget();

    try {
      const data = await getExchangeRate(from, to);
      state.currency.rate = data.rates[to];
      state.currency.converted = amount * data.rates[to];
      state.currency.updatedAt = data.date || "today";
      saveToStorage();
    } catch (err) {
      state.currency.error = err.message;
    } finally {
      state.currency.loading = false;
      renderCurrencyAndBudget();
    }
  }

  if (e.target.id === "activity-form") {
    e.preventDefault();
    const candidate = {
      id: state.editingActivityId || String(Date.now()),
      title: document.getElementById("act-title").value.trim(),
      location: document.getElementById("act-location").value.trim(),
      date: document.getElementById("act-date").value,
      startTime: document.getElementById("act-start").value,
      endTime: document.getElementById("act-end").value,
      category: document.getElementById("act-category").value,
      cost: Math.max(0, Number(document.getElementById("act-cost").value) || 0),
    };

    if (!candidate.title || !candidate.location || !candidate.date) {
      return showToast("Title, location, and date are required.");
    }
    if (toMinutes(candidate.endTime) <= toMinutes(candidate.startTime)) {
      return showToast("End time must be after start time.");
    }

    const overlap = findOverlap(candidate, state.editingActivityId);
    if (overlap) {
      return showToast(`Overlaps with "${overlap.title}" (${overlap.startTime}–${overlap.endTime}).`);
    }

    if (state.editingActivityId) {
      state.activities = state.activities.map((a) => (a.id === state.editingActivityId ? candidate : a));
      state.editingActivityId = null;
    } else {
      state.activities.push(candidate);
    }

    state.filters.date = "all";
    saveToStorage();
    renderItinerary();
    renderCurrencyAndBudget();
    showToast("Activity saved.");
  }

  if (e.target.id === "save-trip-form") {
    e.preventDefault();
    const name = document.getElementById("trip-name").value.trim();
    const startDate = document.getElementById("trip-start").value;
    const endDate = document.getElementById("trip-end").value;

    if (!name || endDate < startDate) {
      return showToast("Enter a trip name and valid date range.");
    }

    const trip = {
      id: String(Date.now()),
      name,
      startDate,
      endDate,
      cityName: state.selectedCity ? state.selectedCity.name : "",
      budgetTotal: state.budgetTotal,
      activities: structuredClone(state.activities),
    };

    state.savedTrips.push(trip);
    state.activeTripId = trip.id;
    saveToStorage();
    renderSavedTrips();
    showToast("Trip saved to LocalStorage.");
  }

  if (e.target.id === "compare-form") {
    e.preventDefault();
    const nameA = document.getElementById("compare-city-a").value.trim();
    const nameB = document.getElementById("compare-city-b").value.trim();
    if (!nameA || !nameB) return showToast("Enter both city names.");

    setLoading(true);
    try {
      const [listA, listB] = await Promise.all([searchCities(nameA), searchCities(nameB)]);
      if (!listA[0] || !listB[0]) return showToast("Could not find one of the cities.");
      const comparison = await compareTwoCities(listA[0], listB[0]);
      renderCompare(comparison);
    } catch (err) {
      showToast(`Comparison error: ${err.message}`);
    } finally {
      setLoading(false);
    }
  }
});

document.addEventListener("click", (e) => {
  const viewBtn = e.target.closest("[data-view]");
  if (viewBtn) return setView(viewBtn.dataset.view);

  const cityBtn = e.target.closest("[data-city-index]");
  if (cityBtn) {
    const city = state.searchResults[Number(cityBtn.dataset.cityIndex)];
    if (city) selectCity(city);
    return;
  }

  if (e.target.id === "refresh-btn" && state.selectedCity) return selectCity(state.selectedCity);

  if (e.target.id === "save-currency-pref-btn") {
    const from = document.getElementById("settings-from").value;
    const to = document.getElementById("settings-to").value;
    if (from === to) return showToast("Pick two different currencies.");
    state.currency.from = from;
    state.currency.to = to;
    saveToStorage();
    renderCurrencyAndBudget();
    showToast("Default currency saved.");
    return;
  }

  if (e.target.id === "clear-storage-btn") {
    localStorage.removeItem(STORAGE_KEY);
    state.activities = [];
    state.savedTrips = [];
    state.favorites = [];
    state.budgetTotal = 50000;
    renderItinerary();
    renderSavedTrips();
    renderCurrencyAndBudget();
    renderCompare();
    renderSettings();
    showToast("Saved data cleared.");
    return;
  }

  if (e.target.id === "cancel-edit-btn") {
    state.editingActivityId = null;
    renderItinerary();
    return;
  }

  const editId = e.target.closest("[data-edit-id]")?.dataset.editId;
  if (editId) {
    state.editingActivityId = editId;
    renderItinerary();
    return;
  }

  const deleteId = e.target.closest("[data-delete-id]")?.dataset.deleteId;
  if (deleteId) {
    state.activities = state.activities.filter((a) => a.id !== deleteId);
    saveToStorage();
    renderItinerary();
    renderCurrencyAndBudget();
    return;
  }

  const openId = e.target.closest("[data-open-trip]")?.dataset.openTrip;
  if (openId) {
    const trip = state.savedTrips.find((t) => t.id === openId);
    if (trip) {
      state.activeTripId = trip.id;
      state.budgetTotal = trip.budgetTotal;
      state.activities = structuredClone(trip.activities);
      saveToStorage();
      renderItinerary();
      renderCurrencyAndBudget();
      setView("itinerary");
    }
    return;
  }

  const dupId = e.target.closest("[data-dup-trip]")?.dataset.dupTrip;
  if (dupId) {
    const trip = state.savedTrips.find((t) => t.id === dupId);
    if (trip) {
      state.savedTrips.push({ ...structuredClone(trip), id: String(Date.now()), name: `${trip.name} (Copy)` });
      saveToStorage();
      renderSavedTrips();
    }
    return;
  }

  const delTripId = e.target.closest("[data-del-trip]")?.dataset.delTrip;
  if (delTripId) {
    state.savedTrips = state.savedTrips.filter((t) => t.id !== delTripId);
    saveToStorage();
    renderSavedTrips();
    return;
  }

  if (e.target.id === "fav-current-btn") {
    if (!state.selectedCity) return showToast("Select a city first.");
    if (!state.favorites.includes(state.selectedCity.name)) {
      state.favorites.push(state.selectedCity.name);
      saveToStorage();
      renderCompare();
      showToast("Added to favourites.");
    }
    return;
  }

  if (e.target.id === "export-trip-btn") {
    const blob = new Blob([JSON.stringify({ budgetTotal: state.budgetTotal, activities: state.activities }, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "tripwise-trip.json";
    a.click();
    URL.revokeObjectURL(url);
    return;
  }

  if (e.target.id === "print-btn") {
    window.print();
  }
});

loadFromStorage();
renderWeather();
renderCurrencyAndBudget();
renderItinerary();
renderSavedTrips();
renderCompare();
renderSettings();