const {
    sendJson,
    setCorsHeaders,
    extractRequestParams,
    toTitleCase,
    getCategoryFallbackImage,
    buildGoogleMapsSearchUrl,
    upsertPlacesToSupabase,
    fetchRealImage,
    fetchSerperMapsBucket,
    mergeAndDeduplicatePlaces
} = require('./_placesHelpers');

const {
    GROQ_CHAT_COMPLETIONS_URL,
    GROQ_MODELS_URL,
    GEMINI_GENERATE_URL,
    NON_CHAT_MODEL_PATTERN,
    GEMINI_MAX_OUTPUT_TOKENS,
    GROQ_LLAMA_MAX_TOKENS,
    GROQ_QWEN_MAX_TOKENS,
    getMaxTokensForModel,
    extractJsonFromText,
    resetCachedGroqModel,
    rankGroqChatModels,
    selectPreferredGroqModel,
    resolveActiveGroqModel,
    callGeminiFallback,
    generateStructuredJsonWithFallback
} = require('./_aiClient');

const OPEN_METEO_GEOCODING_URL = 'https://geocoding-api.open-meteo.com/v1/search';
const OPEN_METEO_FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
const MIN_REAL_PLACES_THRESHOLD = 3;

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

function buildPlanTripSerperBuckets(destination) {
    return [
        {
            placeType: 'tourist_place',
            limit: 6,
            query: `top tourist places in ${destination} India`
        },
        {
            placeType: 'hotel',
            limit: 4,
            query: `best hotels in ${destination} India`
        },
        {
            placeType: 'restaurant',
            limit: 4,
            query: `best restaurants cafes in ${destination} India`
        }
    ];
}

function selectGroupedRealPlaces(rows) {
    const list = Array.isArray(rows) ? rows : [];
    const tourists = list.filter((r) => (r.place_type || 'tourist_place') === 'tourist_place').slice(0, 10);
    const hotels = list.filter((r) => r.place_type === 'hotel').slice(0, 6);
    const restaurants = list.filter((r) => r.place_type === 'restaurant').slice(0, 6);
    const usedFallbacks = new Set();

    return [...tourists, ...hotels, ...restaurants].map((place, idx) => ({
        ...place,
        image_url:
            place.image_url && String(place.image_url).trim()
                ? String(place.image_url).trim()
                : getCategoryFallbackImage(
                      place.place_type,
                      place.category,
                      `${idx}|${place.name || ''}`,
                      usedFallbacks
                  )
    }));
}

async function fetchSupabaseRealPlaces(
    fetchFn,
    supabaseUrl,
    supabaseSecretKey,
    destination,
    serperApiKey = ''
) {
    if (!destination) return [];

    const normalizedDestination = toTitleCase(destination);
    let existingRows = [];

    if (supabaseUrl && supabaseSecretKey) {
        try {
            const cleanUrl = String(supabaseUrl).replace(/\/+$/, '');
            const queryUrl =
                `${cleanUrl}/rest/v1/up_places` +
                `?district=ilike.${encodeURIComponent(normalizedDestination)}` +
                `&order=rating.desc.nullslast&select=*`;

            const res = await fetchFn(queryUrl, {
                method: 'GET',
                headers: {
                    apikey: supabaseSecretKey,
                    Authorization: `Bearer ${supabaseSecretKey}`,
                    Accept: 'application/json'
                }
            });

            if (!res.ok) {
                const dbErrText = await res.text().catch(() => '');
                console.error(
                    `Supabase up_places query failed (${res.status}) for "${normalizedDestination}":`,
                    dbErrText
                );
            } else {
                const rows = await res.json().catch(() => []);
                if (Array.isArray(rows)) {
                    existingRows = rows;
                }
            }
        } catch (err) {
            console.error(
                `Supabase real places lookup error for "${normalizedDestination}":`,
                err && err.message ? err.message : err
            );
        }
    }

    if (existingRows.length >= MIN_REAL_PLACES_THRESHOLD || !serperApiKey) {
        return selectGroupedRealPlaces(existingRows);
    }

    try {
        const usedFallbacks = new Set();
        const buckets = buildPlanTripSerperBuckets(normalizedDestination);
        const bucketResults = await Promise.all(
            buckets.map((bucket) =>
                fetchSerperMapsBucket(fetchFn, serperApiKey, bucket, normalizedDestination, {
                    includeCategory: false,
                    useFallbackImage: true,
                    usedFallbacks,
                    addressFallback: `${normalizedDestination}, India`
                })
            )
        );

        bucketResults.forEach((result, idx) => {
            if (!result.ok) {
                console.error(
                    `Serper Maps lookup failed (${result.status}) for "${buckets[idx].query}":`,
                    result.details || ''
                );
            }
        });

        const freshPlaces = mergeAndDeduplicatePlaces(bucketResults.flatMap((r) => r.places));
        if (freshPlaces.length === 0) {
            return selectGroupedRealPlaces(existingRows);
        }

        let persistedPlaces = freshPlaces;
        if (supabaseUrl && supabaseSecretKey) {
            try {
                persistedPlaces = await upsertPlacesToSupabase(
                    fetchFn,
                    supabaseUrl,
                    supabaseSecretKey,
                    freshPlaces
                );
            } catch (upsertErr) {
                console.error(
                    `Supabase auto-fill upsert failed for "${normalizedDestination}":`,
                    upsertErr && upsertErr.message ? upsertErr.message : upsertErr,
                    upsertErr && upsertErr.details ? upsertErr.details : ''
                );
                persistedPlaces = freshPlaces;
            }
        }

        return selectGroupedRealPlaces(mergeAndDeduplicatePlaces(persistedPlaces, existingRows));
    } catch (serperErr) {
        console.error(
            `Serper Maps auto-fill error for "${normalizedDestination}":`,
            serperErr && serperErr.message ? serperErr.message : serperErr
        );
        return selectGroupedRealPlaces(existingRows);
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

        if (
            !firstResult ||
            !Number.isFinite(Number(firstResult.latitude)) ||
            !Number.isFinite(Number(firstResult.longitude))
        ) {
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
Return ONLY raw valid JSON (starting with "{" and ending with "}", with no markdown code fences or prose outside the JSON) matching the exact schema requested, with realistic costs so that totalPerPerson NEVER exceeds ${budgetPerPerson} INR (${totalGroupCap} INR total for ${people} people).
Keep every text description crisp and concise (1-2 short sentences maximum per field).`;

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

Verified Local Database Places for ${destination} (prioritize these exact landmark, stay, and restaurant names whenever relevant):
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
      "places": [
        {
          "name": "Exact famous monument, temple, fort, lake, or market visited on Day 1",
          "area": "Neighborhood or landmark area",
          "description": "1-sentence highlight"
        }
      ],
      "restaurant": {
        "name": "Popular local restaurant, cafe, or dhaba for Day 1",
        "dish": "Must-try signature dish or thali",
        "pricePerPerson": 250,
        "area": "Street or neighborhood"
      },
      "foodSpot": "Recommended restaurant/eatery with est. ₹ meal cost",
      "stayTip": "Recommended hotel/hostel or checkout tip"
    }
  ],
  "recommendedPlaces": [
    {
      "name": "Exact attraction or hotel name in ${destination}",
      "place_type": "tourist_place or hotel",
      "area": "Neighborhood or landmark area",
      "description": "1-sentence highlight of why to visit or stay"
    }
  ]
}

Important rules:
- Output ONLY raw valid JSON (no markdown fences, no introductory or trailing text).
- Provide exactly ${days} items in "days" (day 1 through day ${days}).
- For every day in "days", ALWAYS include 2-3 real places in "places" (each object with "name", "area", "description") visited on that specific day AND a "restaurant" object ("name", "dish", "pricePerPerson", "area") for that specific day.
- Include "recommendedPlaces" with top tourist spots and budget stays in ${destination}.
- Ensure all values inside "budgetBreakdown" are integers in INR (₹), with transport + stay + food + activities + buffer = totalPerPerson <= ${budgetPerPerson}, and totalGroup = totalPerPerson * ${people}.
- Never invent unrealistically cheap flights; suggest trains/Volvo buses when budget is tight.`;

    return [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt }
    ];
}

function parseFoodSpotFallback(foodSpotText, destination, fallbackPrice) {
    const raw = String(foodSpotText || '').trim();
    const priceMatch = raw.match(/₹\s*([\d,]+)/);
    const extractedPrice = priceMatch ? parseInt(priceMatch[1].replace(/,/g, ''), 10) : fallbackPrice;
    const cleanedName = raw
        .replace(/\([^)]*\)/g, '')
        .replace(/₹[\d,]+/g, '')
        .trim();

    return {
        name: cleanedName || `${destination} Local Diner`,
        dish: 'Popular regional thali & local specials',
        pricePerPerson: Number.isFinite(extractedPrice) && extractedPrice > 0 ? extractedPrice : fallbackPrice,
        area: destination || ''
    };
}

function normalizeItineraryPayload(raw, { days, people, budgetPerPerson, destination = '' }) {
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

    const defaultMealCost = Math.max(150, Math.round((food || budgetPerPerson * 0.2) / Math.max(1, days) / 2));
    const rawDays = Array.isArray(parsed.days) ? parsed.days : [];
    const normalizedDays = [];
    for (let i = 0; i < days; i++) {
        const d = rawDays[i] && typeof rawDays[i] === 'object' ? rawDays[i] : {};

        const rawDayPlaces = Array.isArray(d.places) ? d.places : [];
        const dayPlaces = rawDayPlaces
            .filter((p) => p && typeof p === 'object' && String(p.name || '').trim())
            .slice(0, 3)
            .map((p) => {
                const name = String(p.name).trim();
                const area = String(p.area || destination || '').trim();
                return {
                    name,
                    area,
                    description: String(p.description || p.basic_info || '').trim(),
                    image_url: p.image_url ? String(p.image_url).trim() : null,
                    google_maps_url:
                        p.google_maps_url || buildGoogleMapsSearchUrl(name, destination, area)
                };
            });

        const rawRest = d.restaurant && typeof d.restaurant === 'object' ? d.restaurant : null;
        const restaurantBase =
            rawRest && String(rawRest.name || '').trim()
                ? {
                      name: String(rawRest.name).trim(),
                      dish: String(rawRest.dish || 'Local specialty platter').trim(),
                      pricePerPerson: toPositiveNumber(rawRest.pricePerPerson, defaultMealCost),
                      area: String(rawRest.area || destination || '').trim()
                  }
                : parseFoodSpotFallback(d.foodSpot, destination, defaultMealCost);

        const restaurant = {
            ...restaurantBase,
            google_maps_url:
                (rawRest && rawRest.google_maps_url) ||
                buildGoogleMapsSearchUrl(restaurantBase.name, destination, restaurantBase.area)
        };

        normalizedDays.push({
            day: clampInt(d.day, 1, days, i + 1),
            title: String(d.title || `Day ${i + 1} Exploration`).trim(),
            morning: String(d.morning || 'Explore key morning attractions and local surroundings.').trim(),
            afternoon: String(d.afternoon || 'Visit main heritage/nature spots nearby.').trim(),
            evening: String(d.evening || 'Relax at popular evening viewpoint or local bazaar.').trim(),
            places: dayPlaces,
            restaurant,
            foodSpot:
                String(d.foodSpot || '').trim() ||
                `${restaurant.name} — ${restaurant.dish} (~₹${restaurant.pricePerPerson})`,
            stayTip: String(d.stayTip || 'Budget-friendly central stay close to transit.').trim()
        });
    }

    const rawRecommended = Array.isArray(parsed.recommendedPlaces) ? parsed.recommendedPlaces : [];
    const normalizedRecommended = rawRecommended
        .filter((p) => p && typeof p === 'object' && String(p.name || '').trim())
        .slice(0, 10)
        .map((p) => {
            const rawType = String(p.place_type || 'tourist_place').trim().toLowerCase();
            return {
                name: String(p.name).trim(),
                place_type: rawType === 'hotel' ? 'hotel' : rawType === 'restaurant' ? 'restaurant' : 'tourist_place',
                area: String(p.area || '').trim(),
                description: String(p.description || '').trim()
            };
        });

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
        days: normalizedDays,
        recommendedPlaces: normalizedRecommended
    };
}

function buildFallbackRealPlacesFromItinerary(itinerary, normalizedDestination) {
    const recList =
        itinerary && Array.isArray(itinerary.recommendedPlaces) ? itinerary.recommendedPlaces : [];
    const usedFallbacks = new Set();

    const mapped = recList
        .filter((p) => p && p.name)
        .map((p, idx) => {
            const area = p.area || normalizedDestination;
            const placeType = p.place_type || 'tourist_place';
            return {
                district: normalizedDestination,
                place_type: placeType,
                name: p.name,
                area,
                address: `${area}, ${normalizedDestination}, India`,
                basic_info:
                    p.description ||
                    `${placeType === 'hotel' ? 'Recommended budget stay' : 'Popular attraction'} in ${normalizedDestination}`,
                description: p.description || '',
                image_url: getCategoryFallbackImage(placeType, null, `${idx}|${p.name}`, usedFallbacks),
                google_maps_url: buildGoogleMapsSearchUrl(p.name, normalizedDestination),
                latitude: null,
                longitude: null,
                rating: null,
                rating_count: null,
                source: 'ai_recommended'
            };
        });

    if (mapped.length > 0) {
        return mapped;
    }

    const daysList = itinerary && Array.isArray(itinerary.days) ? itinerary.days : [];
    const fromDays = daysList.slice(0, 4).map((d, idx) => {
        const firstDayPlace = Array.isArray(d.places) && d.places[0] ? d.places[0] : null;
        const name =
            (firstDayPlace && firstDayPlace.name) ||
            d.title ||
            `${normalizedDestination} Sightseeing Day ${idx + 1}`;
        return {
            district: normalizedDestination,
            place_type: 'tourist_place',
            name,
            area: (firstDayPlace && firstDayPlace.area) || normalizedDestination,
            address: `${normalizedDestination}, India`,
            basic_info:
                (firstDayPlace && firstDayPlace.description) ||
                d.morning ||
                d.afternoon ||
                `Top stop in ${normalizedDestination}`,
            description: d.morning || '',
            image_url:
                (firstDayPlace && firstDayPlace.image_url) ||
                getCategoryFallbackImage('tourist_place', null, `${idx}|${name}`, usedFallbacks),
            google_maps_url: buildGoogleMapsSearchUrl(name, normalizedDestination),
            latitude: null,
            longitude: null,
            rating: null,
            rating_count: null,
            source: 'ai_recommended'
        };
    });

    if (fromDays.length > 0) {
        return fromDays;
    }

    return [
        {
            district: normalizedDestination,
            place_type: 'tourist_place',
            name: `${normalizedDestination} City Center & Sightseeing`,
            area: normalizedDestination,
            address: `${normalizedDestination}, India`,
            basic_info: `Explore major landmarks and local markets in ${normalizedDestination}.`,
            description: `Explore ${normalizedDestination}.`,
            image_url: getCategoryFallbackImage('tourist_place', null, normalizedDestination, usedFallbacks),
            google_maps_url: buildGoogleMapsSearchUrl(`${normalizedDestination} tourist places`, ''),
            latitude: null,
            longitude: null,
            rating: null,
            rating_count: null,
            source: 'ai_recommended'
        }
    ];
}

function isNonUnsplashPhoto(url) {
    const clean = String(url || '').trim();
    return Boolean(clean && clean.startsWith('http') && !clean.includes('images.unsplash.com/'));
}

async function enrichItineraryDays({ itinerary, destination, realPlaces, fetchFn, serperApiKey }) {
    if (!itinerary || !Array.isArray(itinerary.days)) return itinerary;

    const realAttractions = (Array.isArray(realPlaces) ? realPlaces : []).filter(
        (p) => p && (p.place_type || 'tourist_place') === 'tourist_place'
    );
    const recAttractions = (Array.isArray(itinerary.recommendedPlaces) ? itinerary.recommendedPlaces : []).filter(
        (p) => p && (p.place_type || 'tourist_place') === 'tourist_place'
    );

    const existingImageByName = new Map();
    for (const p of Array.isArray(realPlaces) ? realPlaces : []) {
        if (p && p.name && isNonUnsplashPhoto(p.image_url)) {
            existingImageByName.set(String(p.name).trim().toLowerCase(), p.image_url);
        }
    }

    const usedFallbacks = new Set();
    const requestImageMemo = new Map();
    const fallbackPool = realAttractions.length > 0 ? realAttractions : recAttractions;
    let fallbackCursor = 0;

    async function resolvePlacePhoto(name, type, seedKey) {
        const normalizedKey = `${type}|${String(name || '').trim().toLowerCase()}`;
        if (existingImageByName.has(String(name || '').trim().toLowerCase())) {
            return existingImageByName.get(String(name || '').trim().toLowerCase());
        }
        if (requestImageMemo.has(normalizedKey)) {
            return requestImageMemo.get(normalizedKey);
        }
        const photoUrl = await fetchRealImage(name, destination, type, {
            fetchFn,
            serperApiKey,
            seed: seedKey,
            usedFallbacks
        });
        requestImageMemo.set(normalizedKey, photoUrl);
        return photoUrl;
    }

    await Promise.all(
        itinerary.days.map(async (day, dayIdx) => {
            if (!Array.isArray(day.places) || day.places.length === 0) {
                const synthesized = [];
                if (fallbackPool.length > 0) {
                    const count = Math.min(2, fallbackPool.length);
                    for (let j = 0; j < count; j++) {
                        const pick = fallbackPool[fallbackCursor % fallbackPool.length];
                        fallbackCursor += 1;
                        if (pick && pick.name && !synthesized.some((s) => s.name === pick.name)) {
                            synthesized.push({
                                name: pick.name,
                                area: pick.area || destination,
                                description:
                                    pick.description ||
                                    pick.basic_info ||
                                    `Key sightseeing stop in ${destination}`,
                                image_url: isNonUnsplashPhoto(pick.image_url) ? pick.image_url : null,
                                google_maps_url:
                                    pick.google_maps_url || buildGoogleMapsSearchUrl(pick.name, destination, pick.area)
                            });
                        }
                    }
                }
                if (synthesized.length === 0) {
                    synthesized.push({
                        name: day.title || `${destination} Highlights`,
                        area: destination,
                        description: day.morning || day.afternoon || `Explore ${destination}`,
                        image_url: null,
                        google_maps_url: buildGoogleMapsSearchUrl(
                            day.title || `${destination} sightseeing`,
                            destination
                        )
                    });
                }
                day.places = synthesized;
            }

            await Promise.all(
                day.places.map(async (place, placeIdx) => {
                    if (!isNonUnsplashPhoto(place.image_url)) {
                        place.image_url = await resolvePlacePhoto(
                            place.name,
                            'tourist_place',
                            `day-${dayIdx}-place-${placeIdx}-${place.name}`
                        );
                    }
                    place.google_maps_url =
                        place.google_maps_url || buildGoogleMapsSearchUrl(place.name, destination, place.area);
                })
            );

            if (day.restaurant && day.restaurant.name) {
                day.restaurant.google_maps_url =
                    day.restaurant.google_maps_url ||
                    buildGoogleMapsSearchUrl(day.restaurant.name, destination, day.restaurant.area);
                if (!isNonUnsplashPhoto(day.restaurant.image_url)) {
                    day.restaurant.image_url = await resolvePlacePhoto(
                        day.restaurant.name,
                        'restaurant',
                        `day-${dayIdx}-rest-${day.restaurant.name}`
                    );
                }
            }
        })
    );

    return itinerary;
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
    const startingCity = toTitleCase(params.startingCity || '');
    const destination = toTitleCase(params.destination || '');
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

    const rawGroqKey = deps.groqApiKey ?? process.env.GROQ_API_KEY;
    const groqApiKey = String(rawGroqKey || '').trim().replace(/^['"]|['"]$/g, '');
    const rawGeminiKey = deps.geminiApiKey ?? process.env.GEMINI_API_KEY;
    const geminiApiKey = String(rawGeminiKey || '').trim().replace(/^['"]|['"]$/g, '');
    const rawSerperKey = deps.serperApiKey ?? process.env.SERPER_API_KEY;
    const serperApiKey = String(rawSerperKey || '').trim().replace(/^['"]|['"]$/g, '');
    const supabaseUrl = deps.supabaseUrl ?? process.env.SUPABASE_URL;
    const supabaseSecretKey = deps.supabaseSecretKey ?? process.env.SUPABASE_SECRET_KEY;
    const fetchFn = deps.fetchImpl || global.fetch;

    if (!groqApiKey && !geminiApiKey) {
        return sendJson(res, 500, {
            error: 'Neither GROQ_API_KEY nor GEMINI_API_KEY environment variable is configured.'
        });
    }
    if (typeof fetchFn !== 'function') {
        return sendJson(res, 500, { error: 'Fetch API is unavailable in this Node runtime.' });
    }

    try {
        const [realPlaces, weather] = await Promise.all([
            fetchSupabaseRealPlaces(fetchFn, supabaseUrl, supabaseSecretKey, destination, serperApiKey),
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

        const aiOutcome = await generateStructuredJsonWithFallback({
            fetchFn,
            groqApiKey,
            geminiApiKey,
            messages,
            bypassModelCache: Boolean(deps.bypassModelCache),
            temperature: 0.4,
            geminiMaxOutputTokens: GEMINI_MAX_OUTPUT_TOKENS
        });

        if (!aiOutcome.ok || !aiOutcome.parsed) {
            return sendJson(res, 502, {
                error: aiOutcome.error,
                status: aiOutcome.status,
                modelTried: aiOutcome.modelTried,
                details: aiOutcome.details || ''
            });
        }

        const itinerary = normalizeItineraryPayload(aiOutcome.parsed, {
            days,
            people,
            budgetPerPerson,
            destination
        });

        await enrichItineraryDays({
            itinerary,
            destination,
            realPlaces,
            fetchFn,
            serperApiKey
        });

        const finalRealPlaces =
            Array.isArray(realPlaces) && realPlaces.length > 0
                ? realPlaces
                : buildFallbackRealPlacesFromItinerary(itinerary, destination);

        return sendJson(res, 200, {
            weather,
            itinerary,
            realPlaces: finalRealPlaces
        });
    } catch (err) {
        console.error('Error in /api/plan-trip:', err);
        return sendJson(res, 500, {
            error: err && err.message ? err.message : 'Failed to generate AI trip plan.'
        });
    }
}

handler.GROQ_CHAT_COMPLETIONS_URL = GROQ_CHAT_COMPLETIONS_URL;
handler.GROQ_MODELS_URL = GROQ_MODELS_URL;
handler.GEMINI_GENERATE_URL = GEMINI_GENERATE_URL;
handler.GEMINI_MAX_OUTPUT_TOKENS = GEMINI_MAX_OUTPUT_TOKENS;
handler.NON_CHAT_MODEL_PATTERN = NON_CHAT_MODEL_PATTERN;
handler.GROQ_LLAMA_MAX_TOKENS = GROQ_LLAMA_MAX_TOKENS;
handler.GROQ_QWEN_MAX_TOKENS = GROQ_QWEN_MAX_TOKENS;
handler.getMaxTokensForModel = getMaxTokensForModel;
handler.extractJsonFromText = extractJsonFromText;
handler.rankGroqChatModels = rankGroqChatModels;
handler.selectPreferredGroqModel = selectPreferredGroqModel;
handler.resolveActiveGroqModel = resolveActiveGroqModel;
handler.resetCachedGroqModel = resetCachedGroqModel;
handler.callGeminiFallback = callGeminiFallback;
handler.generateStructuredJsonWithFallback = generateStructuredJsonWithFallback;
handler.fetchSupabaseRealPlaces = fetchSupabaseRealPlaces;
handler.buildPlanTripSerperBuckets = buildPlanTripSerperBuckets;
handler.fetchLiveWeather = fetchLiveWeather;
handler.buildGroqMessages = buildGroqMessages;
handler.normalizeItineraryPayload = normalizeItineraryPayload;
handler.enrichItineraryDays = enrichItineraryDays;
handler.toTitleCase = toTitleCase;
handler.buildFallbackRealPlacesFromItinerary = buildFallbackRealPlacesFromItinerary;

module.exports = handler;
