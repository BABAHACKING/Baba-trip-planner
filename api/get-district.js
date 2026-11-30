const {
    DEFAULT_DISTRICT,
    sendJson,
    setCorsHeaders,
    extractRequestParams,
    formatPlaceRecord,
    upsertPlacesToSupabase
} = require('./_placesHelpers');

const MIN_CACHED_PLACES = 5;

const JUNK_KEYWORD_PATTERN =
    /\b(library|libraries|school|schools|college|colleges|hospital|hospitals|travel\s+agency|travel\s+agencies|coaching|bank|banks|atm)\b/i;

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

function isJunkPlace(item) {
    if (!item || typeof item !== 'object') return true;
    const textToInspect = [
        item.title,
        item.name,
        item.category,
        item.type,
        Array.isArray(item.types) ? item.types.join(' ') : ''
    ]
        .filter(Boolean)
        .join(' ');
    return JUNK_KEYWORD_PATTERN.test(textToInspect);
}

async function fetchSerperMapsBucket(fetchFn, serperApiKey, bucket, district) {
    const res = await fetchFn('https://google.serper.dev/maps', {
        method: 'POST',
        headers: {
            'X-API-KEY': serperApiKey,
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({
            q: bucket.query,
            gl: 'in',
            hl: 'en'
        })
    });

    if (!res.ok) {
        const details = await res.text().catch(() => '');
        return {
            ok: false,
            status: res.status,
            details: details.slice(0, 200),
            places: []
        };
    }

    const json = await res.json().catch(() => ({}));
    const rawPlaces = Array.isArray(json.places)
        ? json.places
        : Array.isArray(json.organic)
        ? json.organic
        : [];

    const cleanPlaces = [];
    for (const item of rawPlaces.slice(0, 10)) {
        if (isJunkPlace(item)) continue;
        const formatted = formatPlaceRecord(item, {
            district,
            placeType: bucket.placeType,
            category: bucket.category,
            includeCategory: true,
            useFallbackImage: true
        });
        if (formatted) {
            cleanPlaces.push(formatted);
        }
    }

    return { ok: true, places: cleanPlaces };
}

function mergeAndDeduplicatePlaces(primaryRows, extraRows = []) {
    const map = new Map();
    for (const row of [...primaryRows, ...extraRows]) {
        if (!row || !row.name) continue;
        const key = `${String(row.district || '').toLowerCase()}|${String(row.place_type || 'tourist_place').toLowerCase()}|${String(row.name).toLowerCase()}`;
        if (!map.has(key)) {
            map.set(key, row);
        }
    }
    return Array.from(map.values()).sort((a, b) => (Number(b.rating) || 0) - (Number(a.rating) || 0));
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
    const district = String(params.name || params.district || DEFAULT_DISTRICT).trim() || DEFAULT_DISTRICT;

    const supabaseUrl = deps.supabaseUrl ?? process.env.SUPABASE_URL;
    const supabaseSecretKey = deps.supabaseSecretKey ?? process.env.SUPABASE_SECRET_KEY;
    const serperApiKey = deps.serperApiKey ?? process.env.SERPER_API_KEY;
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

        if (validCache.length >= MIN_CACHED_PLACES) {
            return sendJson(res, 200, {
                source: 'cache',
                district,
                count: validCache.length,
                places: validCache
            });
        }

        if (!serperApiKey) {
            return sendJson(res, 500, {
                error: 'SERPER_API_KEY environment variable is not configured for live auto-fill.'
            });
        }

        const buckets = buildDistrictQueryBuckets(district);
        const bucketResults = await Promise.all(
            buckets.map((bucket) => fetchSerperMapsBucket(fetchFn, serperApiKey, bucket, district))
        );

        const successfulBuckets = bucketResults.filter((r) => r.ok);
        if (successfulBuckets.length === 0) {
            const firstFailure = bucketResults[0] || {};
            return sendJson(res, 502, {
                error: `Serper Maps requests failed with status ${firstFailure.status || 502}`,
                details: firstFailure.details || ''
            });
        }

        const collectedPlaces = mergeAndDeduplicatePlaces(
            bucketResults.flatMap((r) => r.places)
        );

        if (collectedPlaces.length === 0) {
            return sendJson(res, 200, {
                source: 'serper',
                district,
                count: validCache.length,
                places: validCache
            });
        }

        const upsertedRows = await upsertPlacesToSupabase(
            fetchFn,
            supabaseUrl,
            supabaseSecretKey,
            collectedPlaces
        );

        const finalPlaces = mergeAndDeduplicatePlaces(upsertedRows, validCache);

        return sendJson(res, 200, {
            source: 'serper',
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
handler.JUNK_KEYWORD_PATTERN = JUNK_KEYWORD_PATTERN;
handler.buildDistrictQueryBuckets = buildDistrictQueryBuckets;
handler.isJunkPlace = isJunkPlace;
handler.mergeAndDeduplicatePlaces = mergeAndDeduplicatePlaces;

module.exports = handler;
