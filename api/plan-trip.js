const {
    sendJson,
    setCorsHeaders,
    extractRequestParams,
    getCategoryFallbackImage
} = require('./_placesHelpers');

const GROQ_CHAT_COMPLETIONS_URL = 'https://api.groq.com/openai/v1/chat/completions';
const GROQ_MODEL = 'llama-3.3-70b-versatile';
const OPEN_METEO_GEOCODING_URL = 'https://geocoding-api.open-meteo.com/v1/search';
const OPEN_METEO_FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';

function clampInt(value, min, max, fallback) {
    const num = parseInt(value, 10);
    if (!Number.isFinite(num)) return fallback;
    return Math.max(min, Math.min(max, num));
}

function toPositiveNumber(value, fallback = null) {
    const num = Number(value);
    if (!Number.isFinite(num) || num <= 0) return fallback;
    return Math.round(num);
}

async function fetchSupabaseRealPlaces(fetchFn, supabaseUrl, supabaseSecretKey, destination) {
    if (!supabaseUrl || !supabaseSecretKey || !destination) {
        return [];
    }
    try {
        const cleanUrl = String(supabaseUrl).replace(/\/+$/, '');
        const queryUrl =
            `${cleanUrl}/rest/v1/up_places` +
            `?district=ilike.${encodeURIComponent(destination)}` +
            `&order=rating.desc.nullslast&select=*`;

        const res = await fetchFn(queryUrl, {
            method: 'GET',
            headers: {
                apikey: supabaseSecretKey,
                Authorization: `Bearer ${supabaseSecretKey}`,
                Accept: 'application/json'
            }
        });

        if (!res.ok) return [];
        const rows = await res.json().catch(() => []);
        if (!Array.isArray(rows)) return [];

        const tourists = rows.filter((r) => (r.place_type || 'tourist_place') === 'tourist_place').slice(0, 10);
        const hotels = rows.filter((r) => r.place_type === 'hotel').slice(0, 6);
        const restaurants = rows.filter((r) => r.place_type === 'restaurant').slice(0, 6);

        return [...tourists, ...hotels, ...restaurants].map((place) => ({
            ...place,
            image_url:
                place.image_url && String(place.image_url).trim()
                    ? String(place.image_url).trim()
                    : getCategoryFallbackImage(place.place_type, place.category)
        }));
    } catch (err) {
        console.warn('Supabase real places lookup skipped:', err && err.message ? err.message : err);
        return [];
    }
}

async function fetchLiveWeather(fetchFn, destination) {
    try {
        const geoRes = await fetchFn(
            `${OPEN_METEO_GEOCODING_URL}?name=${encodeURIComponent(destination)}&count=1`
        );
        if (!geoRes.ok) {
            return { available: false, location: destination, daily: [] };
        }

        const geoJson = await geoRes.json().catch(() => ({}));
        const firstResult =
            geoJson && Array.isArray(geoJson.results) && geoJson.results.length > 0
                ? geoJson.results[0]
                : null;

        if (!firstResult || !Number.isFinite(Number(firstResult.latitude)) || !Number.isFinite(Number(firstResult.longitude))) {
            return { available: false, location: destination, daily: [] };
        }

        const lat = Number(firstResult.latitude);
        const lon = Number(firstResult.longitude);
        const locationLabel = [firstResult.name, firstResult.admin1, firstResult.country]
            .filter(Boolean)
            .join(', ');

        const forecastUrl =
            `${OPEN_METEO_FORECAST_URL}?latitude=${encodeURIComponent(lat)}` +
            `&longitude=${encodeURIComponent(lon)}` +
            `&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto`;

        const forecastRes = await fetchFn(forecastUrl);
        if (!forecastRes.ok) {
            return {
                available: false,
                location: locationLabel || destination,
                latitude: lat,
                longitude: lon,
                daily: []
            };
        }

        const forecastJson = await forecastRes.json().catch(() => ({}));
        const dailyData = forecastJson && forecastJson.daily ? forecastJson.daily : {};
        const times = Array.isArray(dailyData.time) ? dailyData.time : [];
        const maxTemps = Array.isArray(dailyData.temperature_2m_max) ? dailyData.temperature_2m_max : [];
        const minTemps = Array.isArray(dailyData.temperature_2m_min) ? dailyData.temperature_2m_min : [];
        const precipProbs = Array.isArray(dailyData.precipitation_probability_max)
            ? dailyData.precipitation_probability_max
            : [];

        const daily = times.slice(0, 5).map((dateStr, idx) => ({
            date: dateStr,
            tempMax: maxTemps[idx] !== undefined ? Number(maxTemps[idx]) : null,
            tempMin: minTemps[idx] !== undefined ? Number(minTemps[idx]) : null,
            precipitationProbabilityMax: precipProbs[idx] !== undefined ? Number(precipProbs[idx]) : null
        }));

        return {
            available: daily.length > 0,
            location: locationLabel || destination,
            latitude: lat,
            longitude: lon,
            timezone: forecastJson.timezone || 'auto',
            daily
        };
    } catch (err) {
        console.warn('Open-Meteo lookup skipped:', err && err.message ? err.message : err);
        return { available: false, location: destination, daily: [] };
    }
}

function buildGroqMessages({
    startingCity,
    destination,
    days,
    people,
    budgetPerPerson,
    groupType,
    vibe,
    weather,
    realPlaces
}) {
    const weatherLines =
        weather && weather.available && weather.daily.length > 0
            ? weather.daily
                  .map(
                      (d) =>
                          `${d.date}: High ${d.tempMax ?? '?'}°C, Low ${d.tempMin ?? '?'}°C, Max Rain Chance ${d.precipitationProbabilityMax ?? '?'}%`
                  )
                  .join('\n')
            : `Live forecast unavailable for ${destination}; use typical seasonal Indian weather knowledge.`;

    const realAttractions = realPlaces
        .filter((p) => (p.place_type || 'tourist_place') === 'tourist_place')
        .map((p) => `- ${p.name} (${p.area || p.district}${p.rating ? `, Rating ${p.rating}` : ''})`)
        .join('\n');
    const realHotels = realPlaces
        .filter((p) => p.place_type === 'hotel')
        .map((p) => `- ${p.name} (${p.area || p.district}${p.rating ? `, Rating ${p.rating}` : ''})`)
        .join('\n');
    const realRestaurants = realPlaces
        .filter((p) => p.place_type === 'restaurant')
        .map((p) => `- ${p.name} (${p.area || p.district}${p.rating ? `, Rating ${p.rating}` : ''})`)
        .join('\n');

    const totalGroupCap = budgetPerPerson * people;

    const systemPrompt = `You are an expert Indian budget travel planner who builds realistic, pocket-friendly itineraries in INR (₹).
You MUST return strictly valid JSON matching the exact schema requested, with realistic costs so that totalPerPerson NEVER exceeds ${budgetPerPerson} INR (${totalGroupCap} INR total for ${people} people).`;

    const userPrompt = `Plan a ${days}-day trip from ${startingCity} to ${destination}, India.

Traveler Profile:
- Starting City: ${startingCity}
- Destination: ${destination}
- Duration: ${days} days
- Group Size: ${people} people
- Group Type: ${groupType}
- Trip Vibe: ${vibe}
- Max Budget Per Person: ₹${budgetPerPerson} (Total Group Budget Cap: ₹${totalGroupCap})

Live Open-Meteo 5-Day Weather (${weather.location || destination}):
${weatherLines}

Verified Local Database Places for ${destination} (prioritize these exact names in days/foodSpot/stayTip whenever relevant):
Tourist Places:
${realAttractions || 'None cached — recommend top real landmarks in ' + destination}

Hotels:
${realHotels || 'None cached — recommend realistic pocket-friendly stays matching ' + groupType + ' budget'}

Restaurants:
${realRestaurants || 'None cached — recommend authentic affordable local dining spots'}

Return a single JSON object with EXACTLY these top-level keys:
{
  "summary": "Short 2-3 sentence trip overview + specific weather & packing advice referencing the live Open-Meteo forecast.",
  "transport": [
    {
      "mode": "Train / Overnight Bus / Flight / Local Scooty / Auto / HRTC Bus",
      "route": "Specific route or local commute advice from ${startingCity} to/within ${destination}",
      "estimatedCostPerPerson": 0,
      "notes": "Booking/timing tip"
    }
  ],
  "budgetBreakdown": {
    "transport": 0,
    "stay": 0,
    "food": 0,
    "activities": 0,
    "buffer": 0,
    "totalPerPerson": 0,
    "totalGroup": 0
  },
  "days": [
    {
      "day": 1,
      "title": "Short energetic day title",
      "morning": "Morning activities and transit timing",
      "afternoon": "Afternoon sightseeing matching ${vibe}",
      "evening": "Evening spots / sunset / market walk",
      "foodSpot": "Recommended restaurant/eatery with est. ₹ meal cost",
      "stayTip": "Recommended hotel/hostel or checkout tip"
    }
  ]
}

Important rules:
- Provide exactly ${days} items in "days" (day 1 through day ${days}).
- Ensure all values inside "budgetBreakdown" are integers in INR (₹), with transport + stay + food + activities + buffer = totalPerPerson <= ${budgetPerPerson}, and totalGroup = totalPerPerson * ${people}.
- Never invent unrealistically cheap flights; suggest trains/Volvo buses when budget is tight.`;

    return [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt }
    ];
}

function normalizeItineraryPayload(raw, { days, people, budgetPerPerson }) {
    const parsed = raw && typeof raw === 'object' ? raw : {};

    const rawBudget = parsed.budgetBreakdown && typeof parsed.budgetBreakdown === 'object' ? parsed.budgetBreakdown : {};
    let transport = Math.max(0, Math.round(Number(rawBudget.transport) || 0));
    let stay = Math.max(0, Math.round(Number(rawBudget.stay) || 0));
    let food = Math.max(0, Math.round(Number(rawBudget.food) || 0));
    let activities = Math.max(0, Math.round(Number(rawBudget.activities) || 0));
    let buffer = Math.max(0, Math.round(Number(rawBudget.buffer) || 0));

    let totalPerPerson = transport + stay + food + activities + buffer;
    if (totalPerPerson === 0) {
        transport = Math.round(budgetPerPerson * 0.25);
        stay = Math.round(budgetPerPerson * 0.3);
        food = Math.round(budgetPerPerson * 0.25);
        activities = Math.round(budgetPerPerson * 0.12);
        buffer = Math.max(0, budgetPerPerson - (transport + stay + food + activities));
        totalPerPerson = transport + stay + food + activities + buffer;
    } else if (totalPerPerson > budgetPerPerson) {
        const scale = budgetPerPerson / totalPerPerson;
        transport = Math.floor(transport * scale);
        stay = Math.floor(stay * scale);
        food = Math.floor(food * scale);
        activities = Math.floor(activities * scale);
        buffer = Math.max(0, budgetPerPerson - (transport + stay + food + activities));
        totalPerPerson = transport + stay + food + activities + buffer;
    }

    const totalGroup = totalPerPerson * people;

    const rawTransport = Array.isArray(parsed.transport)
        ? parsed.transport
        : parsed.transport && typeof parsed.transport === 'object'
        ? [parsed.transport]
        : [];

    const normalizedTransport = rawTransport.map((item) => ({
        mode: String((item && (item.mode || item.type)) || 'Transit').trim(),
        route: String((item && (item.route || item.details || item.description)) || '').trim(),
        estimatedCostPerPerson: Math.max(
            0,
            Math.round(Number(item && (item.estimatedCostPerPerson ?? item.cost ?? 0)) || 0)
        ),
        notes: String((item && item.notes) || '').trim()
    }));

    const rawDays = Array.isArray(parsed.days) ? parsed.days : [];
    const normalizedDays = [];
    for (let i = 0; i < days; i++) {
        const d = rawDays[i] && typeof rawDays[i] === 'object' ? rawDays[i] : {};
        normalizedDays.push({
            day: clampInt(d.day, 1, days, i + 1),
            title: String(d.title || `Day ${i + 1} Exploration`).trim(),
            morning: String(d.morning || 'Explore key morning attractions and local surroundings.').trim(),
            afternoon: String(d.afternoon || 'Visit main heritage/nature spots nearby.').trim(),
            evening: String(d.evening || 'Relax at popular evening viewpoint or local bazaar.').trim(),
            foodSpot: String(d.foodSpot || 'Local popular eatery serving regional specialties.').trim(),
            stayTip: String(d.stayTip || 'Budget-friendly central stay close to transit.').trim()
        });
    }

    return {
        summary: String(parsed.summary || '').trim(),
        transport: normalizedTransport,
        budgetBreakdown: {
            transport,
            stay,
            food,
            activities,
            buffer,
            totalPerPerson,
            totalGroup
        },
        days: normalizedDays
    };
}

async function handler(req, res, deps = {}) {
    setCorsHeaders(res);

    if (req.method === 'OPTIONS') {
        return sendJson(res, 200, { ok: true });
    }

    if (req.method !== 'POST') {
        return sendJson(res, 405, { error: `Method ${req.method} not allowed. Use POST.` });
    }

    const params = extractRequestParams(req);
    const startingCity = String(params.startingCity || '').trim();
    const destination = String(params.destination || '').trim();
    const days = clampInt(params.days, 1, 7, 3);
    const people = clampInt(params.people, 1, 50, 2);
    const budgetPerPerson = toPositiveNumber(params.budgetPerPerson, null);
    const groupType = String(params.groupType || 'Friends').trim() || 'Friends';
    const vibe = String(params.vibe || 'Heritage').trim() || 'Heritage';

    if (!startingCity) {
        return sendJson(res, 400, { error: 'Missing required field: startingCity' });
    }
    if (!destination) {
        return sendJson(res, 400, { error: 'Missing required field: destination' });
    }
    if (!budgetPerPerson) {
        return sendJson(res, 400, { error: 'budgetPerPerson must be a positive INR amount.' });
    }

    const groqApiKey = deps.groqApiKey ?? process.env.GROQ_API_KEY;
    const supabaseUrl = deps.supabaseUrl ?? process.env.SUPABASE_URL;
    const supabaseSecretKey = deps.supabaseSecretKey ?? process.env.SUPABASE_SECRET_KEY;
    const fetchFn = deps.fetchImpl || global.fetch;

    if (!groqApiKey) {
        return sendJson(res, 500, { error: 'GROQ_API_KEY environment variable is not configured.' });
    }
    if (typeof fetchFn !== 'function') {
        return sendJson(res, 500, { error: 'Fetch API is unavailable in this Node runtime.' });
    }

    try {
        const [realPlaces, weather] = await Promise.all([
            fetchSupabaseRealPlaces(fetchFn, supabaseUrl, supabaseSecretKey, destination),
            fetchLiveWeather(fetchFn, destination)
        ]);

        const messages = buildGroqMessages({
            startingCity,
            destination,
            days,
            people,
            budgetPerPerson,
            groupType,
            vibe,
            weather,
            realPlaces
        });

        const groqRes = await fetchFn(GROQ_CHAT_COMPLETIONS_URL, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${groqApiKey}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                model: GROQ_MODEL,
                response_format: { type: 'json_object' },
                temperature: 0.4,
                messages
            })
        });

        if (!groqRes.ok) {
            const errText = await groqRes.text().catch(() => '');
            return sendJson(res, 502, {
                error: `Groq API request failed with status ${groqRes.status}`,
                details: errText.slice(0, 300)
            });
        }

        const groqJson = await groqRes.json();
        const content =
            groqJson &&
            Array.isArray(groqJson.choices) &&
            groqJson.choices[0] &&
            groqJson.choices[0].message &&
            groqJson.choices[0].message.content;

        if (!content) {
            return sendJson(res, 502, { error: 'Groq returned an empty itinerary response.' });
        }

        let parsedItinerary;
        try {
            parsedItinerary = typeof content === 'string' ? JSON.parse(content) : content;
        } catch (parseErr) {
            return sendJson(res, 502, {
                error: 'Groq returned malformed JSON.',
                details: String(content).slice(0, 300)
            });
        }

        const itinerary = normalizeItineraryPayload(parsedItinerary, {
            days,
            people,
            budgetPerPerson
        });

        return sendJson(res, 200, {
            weather,
            itinerary,
            realPlaces
        });
    } catch (err) {
        console.error('Error in /api/plan-trip:', err);
        return sendJson(res, 500, {
            error: err && err.message ? err.message : 'Failed to generate AI trip plan.'
        });
    }
}

handler.GROQ_MODEL = GROQ_MODEL;
handler.fetchSupabaseRealPlaces = fetchSupabaseRealPlaces;
handler.fetchLiveWeather = fetchLiveWeather;
handler.buildGroqMessages = buildGroqMessages;
handler.normalizeItineraryPayload = normalizeItineraryPayload;

module.exports = handler;
