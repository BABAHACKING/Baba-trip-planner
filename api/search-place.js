const {
    DEFAULT_DISTRICT,
    sendJson,
    setCorsHeaders,
    normalizePlaceType,
    extractPinCode,
    extractArea,
    buildBasicInfo,
    extractRequestParams,
    formatPlaceRecord,
    upsertPlacesToSupabase
} = require('./_placesHelpers');

function buildSerperQuery(query, district, placeType) {
    const q = String(query || '').trim();
    const d = String(district || '').trim();
    const parts = [q];

    if (placeType === 'hotel' && !q.toLowerCase().includes('hotel')) {
        parts.push('hotel');
    } else if (placeType === 'restaurant' && !q.toLowerCase().includes('restaurant')) {
        parts.push('restaurant');
    }

    if (d && !q.toLowerCase().includes(d.toLowerCase())) {
        parts.push(`in ${d}, Uttar Pradesh, India`);
    } else if (!q.toLowerCase().includes('uttar pradesh')) {
        parts.push('Uttar Pradesh, India');
    }

    return parts.join(' ').replace(/\s+/g, ' ').trim();
}

function formatSerperResults(serperPlaces, district, placeType) {
    if (!Array.isArray(serperPlaces)) return [];

    const normalizedDistrict = String(district || DEFAULT_DISTRICT).trim() || DEFAULT_DISTRICT;
    const normalizedType = normalizePlaceType(placeType);
    const seenKeys = new Set();
    const formatted = [];

    for (const item of serperPlaces.slice(0, 10)) {
        const record = formatPlaceRecord(item, {
            district: normalizedDistrict,
            placeType: normalizedType,
            includeCategory: false,
            useFallbackImage: false
        });
        if (!record) continue;

        const conflictKey = `${normalizedDistrict.toLowerCase()}|${normalizedType}|${record.name.toLowerCase()}`;
        if (seenKeys.has(conflictKey)) continue;
        seenKeys.add(conflictKey);
        formatted.push(record);
    }

    return formatted;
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
    const query = String(params.query || '').trim();
    const district = String(params.district || DEFAULT_DISTRICT).trim() || DEFAULT_DISTRICT;
    const placeType = normalizePlaceType(params.place_type);

    if (!query) {
        return sendJson(res, 400, { error: 'Missing required parameter: query' });
    }

    const serperApiKey = deps.serperApiKey ?? process.env.SERPER_API_KEY;
    const supabaseUrl = deps.supabaseUrl ?? process.env.SUPABASE_URL;
    const supabaseSecretKey = deps.supabaseSecretKey ?? process.env.SUPABASE_SECRET_KEY;
    const fetchFn = deps.fetchImpl || global.fetch;

    if (!serperApiKey) {
        return sendJson(res, 500, { error: 'SERPER_API_KEY environment variable is not configured.' });
    }
    if (!supabaseUrl || !supabaseSecretKey) {
        return sendJson(res, 500, {
            error: 'SUPABASE_URL or SUPABASE_SECRET_KEY environment variable is not configured.'
        });
    }
    if (typeof fetchFn !== 'function') {
        return sendJson(res, 500, { error: 'Fetch API is unavailable in this Node runtime.' });
    }

    try {
        const serperQuery = buildSerperQuery(query, district, placeType);
        const serperRes = await fetchFn('https://google.serper.dev/places', {
            method: 'POST',
            headers: {
                'X-API-KEY': serperApiKey,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                q: serperQuery,
                gl: 'in',
                hl: 'en'
            })
        });

        if (!serperRes.ok) {
            const errBody = await serperRes.text().catch(() => '');
            return sendJson(res, 502, {
                error: `Serper Places request failed with status ${serperRes.status}`,
                details: errBody.slice(0, 300)
            });
        }

        const serperJson = await serperRes.json();
        const formattedPlaces = formatSerperResults(serperJson.places || [], district, placeType);

        if (formattedPlaces.length === 0) {
            return sendJson(res, 200, {
                source: 'serper',
                district,
                place_type: placeType,
                query,
                count: 0,
                places: []
            });
        }

        const resultPlaces = await upsertPlacesToSupabase(
            fetchFn,
            supabaseUrl,
            supabaseSecretKey,
            formattedPlaces
        );

        return sendJson(res, 200, {
            source: 'serper',
            district,
            place_type: placeType,
            query,
            count: resultPlaces.length,
            places: resultPlaces
        });
    } catch (err) {
        console.error('Error in /api/search-place:', err);
        return sendJson(res, err && err.statusCode ? err.statusCode : 500, {
            error: err && err.message ? err.message : 'Failed to search and store places.',
            ...(err && err.details ? { details: err.details } : {})
        });
    }
}

handler.normalizePlaceType = normalizePlaceType;
handler.extractPinCode = extractPinCode;
handler.extractArea = extractArea;
handler.buildBasicInfo = buildBasicInfo;
handler.buildSerperQuery = buildSerperQuery;
handler.formatSerperResults = formatSerperResults;

module.exports = handler;
