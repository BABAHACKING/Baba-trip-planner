const {
    DEFAULT_DISTRICT,
    JUNK_KEYWORD_PATTERN,
    sendJson,
    setCorsHeaders,
    toTitleCase,
    extractPinCode,
    toFiniteNumber,
    buildGoogleMapsSearchUrl,
    extractRequestParams,
    upsertPlacesToSupabase,
    isJunkPlace,
    fetchRealImage,
    fetchSerperMapsBucket,
    mergeAndDeduplicatePlaces
} = require('./_placesHelpers');

const {
    GEMINI_MAX_OUTPUT_TOKENS,
    generateStructuredJsonWithFallback
} = require('./_aiClient');

const MIN_CACHED_PLACES = 5;
const MIN_STAYS_FOOD_COUNT = 3;

function buildDistrictQueryBuckets(district) {
    return [
        {
            placeType: 'tourist_place',
            category: 'sacred_places',
            query: `famous temples mandir ghat mosque in ${district} India`
        },
        {
            placeType: 'tourist_place',
            category: 'heritage_places',
            query: `historical fort monument museum in ${district} India`
        },
        {
            placeType: 'tourist_place',
            category: 'waterfalls_mountains',
            query: `waterfall hill dam lake nature spot in ${district} India`
        },
        {
            placeType: 'tourist_place',
            category: 'parks_malls',
            query: `famous parks gardens malls in ${district} India`
        },
        {
            placeType: 'hotel',
            category: null,
            query: `best hotels in ${district} India`
        },
        {
            placeType: 'restaurant',
            category: null,
            query: `best restaurants in ${district} India`
        }
    ];
}

function attachGoogleMapsUrl(place, district) {
    if (!place || typeof place !== 'object') return place;
    if (typeof place.google_maps_url === 'string' && place.google_maps_url.trim()) {
        return place;
    }
    const lat = toFiniteNumber(place.latitude);
    const lon = toFiniteNumber(place.longitude);
    const url =
        lat !== null && lon !== null
            ? `https://www.google.com/maps?q=${encodeURIComponent(lat)},${encodeURIComponent(lon)}`
            : buildGoogleMapsSearchUrl(place.name, place.district || district, place.area);
    return {
        ...place,
        google_maps_url: url
    };
}

function toPersistablePlaceRecord(place, district) {
    return {
        district: place.district || district,
        place_type: place.place_type || 'tourist_place',
        category: place.category ?? null,
        name: place.name,
        area: place.area || district,
        address: place.address || `${district}, India`,
        pin_code: place.pin_code ?? extractPinCode(place.address),
        basic_info: place.basic_info || '',
        image_url: place.image_url || null,
        latitude: toFiniteNumber(place.latitude),
        longitude: toFiniteNumber(place.longitude),
        rating: toFiniteNumber(place.rating),
        rating_count: place.rating_count ?? null
    };
}

async function generateMissingStaysAndFoodWithAI({
    district,
    needHotels,
    needRestaurants,
    fetchFn,
    groqApiKey,
    geminiApiKey,
    serperApiKey,
    allowSerperImages = false,
    bypassModelCache = false
}) {
    if ((!needHotels && !needRestaurants) || (!geminiApiKey && !groqApiKey)) {
        return [];
    }

    const requestedParts = [];
    if (needHotels) {
        requestedParts.push(`"hotels": 6 real, well-known budget and mid-range hotels, hostels, or stays in ${district}, India`);
    }
    if (needRestaurants) {
        requestedParts.push(`"restaurants": 6 real, popular local restaurants, cafes, or eateries in ${district}, India`);
    }

    const systemPrompt = `You are a knowledgeable Indian travel concierge.
Return ONLY raw valid JSON (starting with "{" and ending with "}", no markdown fences or commentary).`;

    const userPrompt = `Provide verified, real-world places in ${district}, India for travelers:
${requestedParts.map((p) => `- ${p}`).join('\n')}

Return raw JSON using ONLY these keys:
{
  ${needHotels ? `"hotels": [
    {
      "name": "Exact real hotel or hostel name in ${district}",
      "area": "Neighborhood or road",
      "address": "Street address, ${district}, India",
      "basic_info": "Concise 1-sentence stay summary with approx ₹/night range",
      "rating": 4.3
    }
  ]${needRestaurants ? ',' : ''}` : ''}
  ${needRestaurants ? `"restaurants": [
    {
      "name": "Exact real restaurant or cafe name in ${district}",
      "area": "Neighborhood or market",
      "address": "Street address, ${district}, India",
      "basic_info": "Concise 1-sentence food specialty & approx ₹/person cost",
      "rating": 4.4
    }
  ]` : ''}
}

Rules:
- Only include REAL well-known places actually located in ${district}, India.
- Output 6 items per requested array with concise 1-sentence "basic_info" and realistic ratings between 3.9 and 4.8.`;

    const aiOutcome = await generateStructuredJsonWithFallback({
        fetchFn,
        groqApiKey,
        geminiApiKey,
        bypassModelCache,
        temperature: 0.3,
        geminiMaxOutputTokens: GEMINI_MAX_OUTPUT_TOKENS,
        messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt }
        ]
    });

    if (!aiOutcome.ok || !aiOutcome.parsed) {
        console.warn(`AI stays/food generation failed for "${district}":`, aiOutcome.error);
        return [];
    }

    const parsed = aiOutcome.parsed;
    const rawItems = [];
    if (needHotels && Array.isArray(parsed.hotels)) {
        parsed.hotels.slice(0, 6).forEach((item, idx) => {
            rawItems.push({ item, placeType: 'hotel', idx });
        });
    }
    if (needRestaurants && Array.isArray(parsed.restaurants)) {
        parsed.restaurants.slice(0, 6).forEach((item, idx) => {
            rawItems.push({ item, placeType: 'restaurant', idx });
        });
    }

    const usedFallbacks = new Set();
    const validEntries = rawItems.filter(
        ({ item }) => item && typeof item === 'object' && String(item.name || '').trim() && !isJunkPlace(item)
    );

    const enriched = await Promise.all(
        validEntries.map(async ({ item, placeType, idx }) => {
            const name = String(item.name).trim();
            const area = String(item.area || district).trim() || district;
            const address = String(item.address || `${area}, ${district}, India`).trim();
            const parsedRating = toFiniteNumber(item.rating);
            const rating =
                parsedRating !== null && parsedRating >= 1 && parsedRating <= 5
                    ? Number(parsedRating.toFixed(1))
                    : 4.3;

            const imageUrl = await fetchRealImage(name, district, placeType, {
                fetchFn,
                serperApiKey: allowSerperImages ? serperApiKey : '',
                skipSerper: !allowSerperImages,
                seed: `ai-${placeType}-${idx}-${name}`,
                usedFallbacks
            });

            return {
                district,
                place_type: placeType,
                category: null,
                name,
                area,
                address,
                pin_code: extractPinCode(address),
                basic_info:
                    String(item.basic_info || '').trim() ||
                    `${placeType === 'hotel' ? 'Hotel & Stay' : 'Restaurant & Cafe'} in ${district}`,
                image_url: imageUrl,
                latitude: null,
                longitude: null,
                rating,
                rating_count: null,
                google_maps_url: buildGoogleMapsSearchUrl(name, district, area)
            };
        })
    );

    return enriched;
}

async function handler(req, res, deps = {}) {
    setCorsHeaders(res);

    if (req.method === 'OPTIONS') {
        return sendJson(res, 200, { ok: true });
    }

    if (req.method !== 'GET' && req.method !== 'POST') {
        return sendJson(res, 405, { error: `Method ${req.method} not allowed. Use GET or POST.` });
    }

    const params = extractRequestParams(req);
    const rawDistrict = String(params.name || params.district || DEFAULT_DISTRICT).trim() || DEFAULT_DISTRICT;
    const district = toTitleCase(rawDistrict) || DEFAULT_DISTRICT;

    const supabaseUrl = deps.supabaseUrl ?? process.env.SUPABASE_URL;
    const supabaseSecretKey = deps.supabaseSecretKey ?? process.env.SUPABASE_SECRET_KEY;
    const serperApiKey = deps.serperApiKey ?? process.env.SERPER_API_KEY;
    const rawGroqKey = deps.groqApiKey ?? process.env.GROQ_API_KEY;
    const groqApiKey = String(rawGroqKey || '').trim().replace(/^['"]|['"]$/g, '');
    const rawGeminiKey = deps.geminiApiKey ?? process.env.GEMINI_API_KEY;
    const geminiApiKey = String(rawGeminiKey || '').trim().replace(/^['"]|['"]$/g, '');
    const fetchFn = deps.fetchImpl || global.fetch;

    if (!supabaseUrl || !supabaseSecretKey) {
        return sendJson(res, 500, {
            error: 'SUPABASE_URL or SUPABASE_SECRET_KEY environment variable is not configured.'
        });
    }
    if (typeof fetchFn !== 'function') {
        return sendJson(res, 500, { error: 'Fetch API is unavailable in this Node runtime.' });
    }

    try {
        const cleanSupabaseUrl = String(supabaseUrl).replace(/\/+$/, '');
        const cacheUrl =
            `${cleanSupabaseUrl}/rest/v1/up_places` +
            `?district=ilike.${encodeURIComponent(district)}` +
            `&order=rating.desc.nullslast&select=*`;

        const cacheRes = await fetchFn(cacheUrl, {
            method: 'GET',
            headers: {
                apikey: supabaseSecretKey,
                Authorization: `Bearer ${supabaseSecretKey}`,
                Accept: 'application/json'
            }
        });

        if (!cacheRes.ok) {
            const dbErr = await cacheRes.text().catch(() => '');
            return sendJson(res, 502, {
                error: `Supabase query failed with status ${cacheRes.status}`,
                details: dbErr.slice(0, 300)
            });
        }

        const cachedRows = await cacheRes.json().catch(() => []);
        const validCache = Array.isArray(cachedRows) ? cachedRows : [];
        const cachedHotelsCount = validCache.filter((p) => p && p.place_type === 'hotel').length;
        const cachedRestaurantsCount = validCache.filter((p) => p && p.place_type === 'restaurant').length;

        if (
            validCache.length >= MIN_CACHED_PLACES &&
            cachedHotelsCount >= MIN_STAYS_FOOD_COUNT &&
            cachedRestaurantsCount >= MIN_STAYS_FOOD_COUNT
        ) {
            const cachedWithMaps = validCache.map((p) => attachGoogleMapsUrl(p, district));
            return sendJson(res, 200, {
                source: 'cache',
                district,
                count: cachedWithMaps.length,
                places: cachedWithMaps
            });
        }

        const hasAiFallback = Boolean(geminiApiKey || groqApiKey);
        if (!serperApiKey && !hasAiFallback) {
            return sendJson(res, 500, {
                error: 'SERPER_API_KEY, GEMINI_API_KEY, or GROQ_API_KEY must be configured for live auto-fill.'
            });
        }

        let serperPlaces = [];
        let serperFailed = false;
        let firstSerperFailure = null;
        const usedFallbacks = new Set();

        if (serperApiKey) {
            const allBuckets = buildDistrictQueryBuckets(district);
            const bucketsToQuery =
                validCache.length < MIN_CACHED_PLACES
                    ? allBuckets
                    : allBuckets.filter(
                          (b) =>
                              (b.placeType === 'hotel' && cachedHotelsCount < MIN_STAYS_FOOD_COUNT) ||
                              (b.placeType === 'restaurant' && cachedRestaurantsCount < MIN_STAYS_FOOD_COUNT)
                      );

            if (bucketsToQuery.length > 0) {
                const bucketResults = await Promise.all(
                    bucketsToQuery.map((bucket) =>
                        fetchSerperMapsBucket(fetchFn, serperApiKey, bucket, district, {
                            includeCategory: true,
                            useFallbackImage: true,
                            usedFallbacks
                        })
                    )
                );

                const successfulBuckets = bucketResults.filter((r) => r.ok);
                if (successfulBuckets.length === 0) {
                    serperFailed = true;
                    firstSerperFailure = bucketResults[0] || {};
                    if (!hasAiFallback) {
                        return sendJson(res, 502, {
                            error: `Serper Maps requests failed with status ${firstSerperFailure.status || 502}`,
                            details: firstSerperFailure.details || ''
                        });
                    }
                } else {
                    serperPlaces = mergeAndDeduplicatePlaces(bucketResults.flatMap((r) => r.places));
                }
            }
        }

        const combinedSoFar = mergeAndDeduplicatePlaces(serperPlaces, validCache);
        const needHotels =
            combinedSoFar.filter((p) => p.place_type === 'hotel').length < MIN_STAYS_FOOD_COUNT;
        const needRestaurants =
            combinedSoFar.filter((p) => p.place_type === 'restaurant').length < MIN_STAYS_FOOD_COUNT;

        let aiGeneratedPlaces = [];
        if ((needHotels || needRestaurants) && hasAiFallback) {
            aiGeneratedPlaces = await generateMissingStaysAndFoodWithAI({
                district,
                needHotels,
                needRestaurants,
                fetchFn,
                groqApiKey,
                geminiApiKey,
                serperApiKey,
                allowSerperImages: false,
                bypassModelCache: Boolean(deps.bypassModelCache)
            });
        }

        const collectedPlaces = mergeAndDeduplicatePlaces(serperPlaces, aiGeneratedPlaces);
        if (collectedPlaces.length === 0) {
            if (serperFailed && firstSerperFailure) {
                return sendJson(res, 502, {
                    error: `Serper Maps requests failed with status ${firstSerperFailure.status || 502}`,
                    details: firstSerperFailure.details || ''
                });
            }
            const fallbackOut = validCache.map((p) => attachGoogleMapsUrl(p, district));
            return sendJson(res, 200, {
                source: serperApiKey ? 'serper' : 'cache',
                district,
                count: fallbackOut.length,
                places: fallbackOut
            });
        }

        let persistedRows = collectedPlaces;
        try {
            const dbPayload = collectedPlaces.map((p) => toPersistablePlaceRecord(p, district));
            persistedRows = await upsertPlacesToSupabase(
                fetchFn,
                supabaseUrl,
                supabaseSecretKey,
                dbPayload
            );
            // Re-attach computed google_maps_url on returned persisted rows if AI/bucket generated one
            const mapUrlByName = new Map(
                collectedPlaces
                    .filter((p) => p.google_maps_url)
                    .map((p) => [`${p.place_type}|${String(p.name).toLowerCase()}`, p.google_maps_url])
            );
            persistedRows = persistedRows.map((row) => {
                const knownUrl = mapUrlByName.get(`${row.place_type}|${String(row.name || '').toLowerCase()}`);
                return knownUrl ? { ...row, google_maps_url: knownUrl } : row;
            });
        } catch (upsertErr) {
            // Re-throw on pure Serper unexpected DB error only if AI fallback wasn't active, OR keep returning places gracefully
            console.error(
                `Supabase upsert warning for "${district}":`,
                upsertErr && upsertErr.message ? upsertErr.message : upsertErr
            );
            persistedRows = collectedPlaces;
        }

        const finalPlaces = mergeAndDeduplicatePlaces(persistedRows, validCache).map((p) =>
            attachGoogleMapsUrl(p, district)
        );

        const source =
            aiGeneratedPlaces.length > 0
                ? serperPlaces.length > 0 || validCache.length > 0
                    ? 'hybrid'
                    : 'ai'
                : 'serper';

        return sendJson(res, 200, {
            source,
            district,
            count: finalPlaces.length,
            places: finalPlaces
        });
    } catch (err) {
        console.error('Error in /api/get-district:', err);
        return sendJson(res, err && err.statusCode ? err.statusCode : 500, {
            error: err && err.message ? err.message : 'Failed to load district places.',
            ...(err && err.details ? { details: err.details } : {})
        });
    }
}

handler.MIN_CACHED_PLACES = MIN_CACHED_PLACES;
handler.MIN_STAYS_FOOD_COUNT = MIN_STAYS_FOOD_COUNT;
handler.JUNK_KEYWORD_PATTERN = JUNK_KEYWORD_PATTERN;
handler.buildDistrictQueryBuckets = buildDistrictQueryBuckets;
handler.generateMissingStaysAndFoodWithAI = generateMissingStaysAndFoodWithAI;
handler.isJunkPlace = isJunkPlace;
handler.mergeAndDeduplicatePlaces = mergeAndDeduplicatePlaces;

module.exports = handler;
