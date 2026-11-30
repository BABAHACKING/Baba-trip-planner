# India Tourist & Smart Trip Planner

A full-stack travel discovery and multi-day itinerary planning application for Uttar Pradesh, combining a React 18 Single-Page Application, static district exploration portals with 980 verified local photos, and an Express 5 REST backend.

## Quick Start

1. **Copy the environment template and add your Gemini API key:**
   ```powershell
   copy .env.example .env
   ```
   Set `GEMINI_API_KEY` inside `.env`.

2. **Install dependencies:**
   ```powershell
   npm install
   ```

3. **Start both Express API (`:5000`) and React + Static Portals (`:3005`):**
   ```powershell
   npm run dev
   ```

4. **Open in Browser:**
   - **Homepage & Interactive Trip Wizard:** `http://localhost:3005/home.html`
   - **Itinerary & Leaflet Map:** `http://localhost:3005/plan`
   - **Traveler Profile & Saved Snapshots:** `http://localhost:3005/profile`
   - **Login / Sign Up:** `http://localhost:3005/login`

## Scripts

- `npm run dev` — Run Express API (`http://localhost:5000`) and React dev server (`http://localhost:3005`) together
- `npm start` — Run React frontend + static portals on port `3005`
- `npm run server` — Run Express 5 backend on port `5000`
- `npm run build` — Create production React bundle in `build/`
- `npm test` — Run Express API integration tests (`tests/api.test.cjs`) and 5-Factor Route Engine tests (`tests/engine.test.mjs`)

## Project Structure

```
.
├── docs/                                   # Project report & setup documentation
├── public/
│   ├── home.html                           # Landing page & modal Trip Wizard entry
│   ├── place-details.html                  # Dynamic detail page for all 98 attractions
│   ├── mirzapur.html, sonebhadra.html, ... # 7 UP district guide portals
│   ├── css/                                # Portal, district-guide & wizard-modal styles
│   ├── js/                                 # places-catalog.js, district-guide.js, wizard-modal.js
│   └── <district>/                         # Verified local destination photography (980 images)
├── server/
│   ├── index.js                            # Express 5 app, CORS, health check & error handlers
│   ├── db.js                               # Atomic JSON collection store (server/data/)
│   ├── auth.js                             # scrypt password hashing & HMAC-SHA256 JWT tokens
│   ├── catalogLoader.js                    # Loads places-catalog.js for /api/places
│   └── routes/                             # authRoutes, placesRoutes, tripsRoutes, aiRoutes, contactRoutes
├── src/
│   ├── App.js                              # React Router (/plan, /profile, /login, /wizard, /)
│   ├── Login.jsx                           # Authenticated Login & Sign Up UI
│   ├── UserProfile.jsx                     # Traveler profile, scoring breakdown & trip history
│   ├── TripPlan.jsx                        # Day-by-day itinerary, lightbox & AI travel guide
│   ├── TripMap.jsx                         # Interactive Leaflet route & marker map
│   ├── ChatWidget.jsx                      # Floating Gemini-backed India travel chat
│   └── services/
│       ├── apiClient.js                    # REST fetch wrapper & JWT session storage
│       ├── geminiService.js                # Server-proxied Gemini chat & itinerary client
│       └── scoringService.js               # 5-Factor Route Engine & deduplicated planner
├── tests/
│   ├── api.test.cjs                        # Express endpoint integration suite
│   └── engine.test.mjs                     # 5-Factor scoring & multi-hub deduplication tests
├── .env.example                            # Environment variable template
├── India_Tourist_Project_Presentation.pptx # 11-slide project presentation deck
└── package.json
```

## Technology Stack

- **Frontend:** React 18.2, React Router DOM v7, Framer Motion, Leaflet v1.9.4, React Icons
- **Backend:** Node.js, Express v5, CORS, dotenv, `@google/generative-ai`
- **Persistence:** Atomic JSON storage (`server/data/`) + `localStorage` fallback & cache
