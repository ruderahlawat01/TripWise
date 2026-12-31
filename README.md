# TripWise — Smart Travel Planner

LIVE LINK - https://ruderahlawat01.github.io/TripWise/

TripWise is a single-page travel planning application built with HTML, CSS, and vanilla JavaScript ES modules. It lets users search destinations, inspect live weather and 7-day forecasts, convert budgets between currencies, build day-wise itineraries, compare cities, and persist trips in `LocalStorage` without full-page reloads.

## Problem Statement
Planning a trip usually means juggling separate search tabs, weather apps, currency calculators, spreadsheets, and notes with no unified budget or schedule conflict checks. TripWise brings remote destination data together with editable user-created itineraries and budgets inside a single stateful interface.

## Features
### Completed Features
- Destination search with debounced input, empty/loading/error states, and `AbortController` request cancellation
- Destination selection with coordinates, timezone, and dynamic view rendering
- Current weather and 7-day forecast cards with readable weather condition labels
- Currency converter with input validation (non-empty, numeric, `> 0`, distinct currencies), loading/error states, and button disable/re-enable
- Itinerary builder: add, edit, delete, filter by date/category, sort by start time, and calculate daily/total costs
- Budget summary tracking total, spent, remaining, daily average, and percentage used
- `LocalStorage` persistence with safe recovery/reset on corrupted JSON

### Advanced Features
- Side-by-side destination comparison
- Overlapping activity detection on the same date and time window
- Saved trips management (save, open, duplicate, delete)
- Favourite destinations
- Trip JSON export and print-friendly itinerary view
- Single curated visual palette (dark-mode toggle removed)

## APIs Used
- [Open-Meteo Geocoding API](https://open-meteo.com/en/docs/geocoding-api) — city search, coordinates, region, and timezone lookup
- [Open-Meteo Weather API](https://open-meteo.com/en/docs) — current weather and 7-day forecast
- [Frankfurter API](https://www.frankfurter.dev/) — currency exchange rates (note: during local testing, browser CORS/network restrictions may trigger fallback handling in `api.js`)

## How to Run the Project
1. Open the `Tripwise` folder in VS Code.
2. Serve the folder over HTTP (for example, using the **Live Server** extension so ES modules load properly).
3. Open `index.html` in your browser.

## Screenshots
- Dashboard: ![Dashboard](screenshots/dashboard.png)
- Compare Destinations: ![Compare Destinations](screenshots/compare.png)
- Itinerary Builder: ![Itinerary Builder](screenshots/itinerary.png)
- Settings: ![Settings](screenshots/settings.png)

## Responsive Behaviour
- **Desktop:** Persistent header, left sidebar navigation, two-column dashboard panels, and a horizontally scrollable 7-day forecast strip.
- **Mobile:** Sidebar adapts into a scrollable navigation bar, stacked cards, and horizontal forecast scrolling.

## Known Limitations
- No backend database, user authentication, bookings, or payments.
- Live weather and currency rates depend on network access and third-party CORS behavior.
- Mobile screenshot (`screenshots/mobile.png`) is not yet included in `screenshots/`.

## Future Improvements
- Local destination clock and sunrise/sunset cards
- Per-panel retry actions for failed API calls
- Trip renaming, date editing, and category-wise budget charts