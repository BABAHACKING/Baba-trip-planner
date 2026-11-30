const DEFAULT_DISTRICT = 'Varanasi';
const VALID_PLACE_TYPES = new Set(['tourist_place', 'hotel', 'restaurant']);

const CATEGORY_FALLBACK_IMAGES = {
    sacred_places: 'https://images.unsplash.com/photo-1561361513-2d000a50f0dc?auto=format&fit=crop&w=900&q=80',
    heritage_places: 'https://images.unsplash.com/photo-1564507592333-c60657eea523?auto=format&fit=crop&w=900&q=80',
    waterfalls_mountains: 'https://images.unsplash.com/photo-1432405972618-c60b0225b8f9?auto=format&fit=crop&w=900&q=80',
    parks_malls: 'https://images.unsplash.com/photo-1585320806297-9794b3e4eeae?auto=format&fit=crop&w=900&q=80',
    hotel: 'https://images.unsplash.com/photo-1566073771259-6a8506099945?auto=format&fit=crop&w=900&q=80',
    restaurant: 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=900&q=80',
    tourist_place: 'https://images.unsplash.com/photo-1564507592333-c60657eea523?auto=format&fit=crop&w=900&q=80'
};

function sendJson(res, statusCode, payload) {
    if (res && typeof res.status === 'function' && typeof res.json === 'function') {
        return res.status(statusCode).json(payload);
    }
    res.statusCode = statusCode;
    if (res && typeof res.setHeader === 'function') {
        res.setHeader('Content-Type', 'application/json');
    }
    return res.end(JSON.stringify(payload));
}

function setCorsHeaders(res) {
    if (!res || typeof res.setHeader !== 'function') return;
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
}

function normalizePlaceType(rawType) {
    const normalized = String(rawType || 'tourist_place').trim().toLowerCase();
    if (normalized === 'hotel' || normalized === 'hotels') return 'hotel';
    if (normalized === 'restaurant' || normalized === 'restaurants' || normalized === 'food') {
        return 'restaurant';
    }
    return VALID_PLACE_TYPES.has(normalized) ? normalized : 'tourist_place';
}

function toFiniteNumber(value) {
    if (value === null || value === undefined || value === '') return null;
    const num = Number(value);
    return Number.isFinite(num) ? num : null;
}

function toNullableInt(value) {
    if (value === null || value === undefined || value === '') return null;
    const cleaned = typeof value === 'string' ? value.replace(/,/g, '') : value;
    const parsed = parseInt(cleaned, 10);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function extractPinCode(address) {
    const match = String(address || '').match(/\b([1-9]\d{5})\b/);
    return match ? match[1] : null;
}

function extractArea(item, address, district) {
    if (item && typeof item.neighborhood === 'string' && item.neighborhood.trim()) {
        return item.neighborhood.trim();
    }
    const rawAddress = String(address || '').trim();
    if (!rawAddress) return district;

    const districtLower = String(district || '').trim().toLowerCase();
    const parts = rawAddress
        .split(',')
        .map((part) => part.replace(/\b[1-9]\d{5}\b/g, '').trim())
        .filter((part) => {
            if (!part) return false;
            const lower = part.toLowerCase();
            if (lower === 'india' || lower === 'uttar pradesh' || lower === 'up') return false;
            if (districtLower && lower === districtLower) return false;
            return true;
        });

    if (parts.length >= 2) {
        return parts[parts.length - 1];
    }
    if (parts.length === 1) {
        return parts[0];
    }
    return district;
}

function buildBasicInfo(item, placeType, district) {
    const labelMap = {
        tourist_place: 'Tourist Place',
        hotel: 'Hotel & Stay',
        restaurant: 'Restaurant & Dining'
    };
    const parts = [];
    const category = String((item && (item.category || item.type)) || '').trim();
    const description = String((item && item.description) || '').trim();
    const priceLevel = String((item && item.priceLevel) || '').trim();

    if (category) parts.push(category);
    if (description) parts.push(description);
    if (priceLevel) parts.push(`Price: ${priceLevel}`);

    if (parts.length === 0) {
        parts.push(`${labelMap[placeType] || 'Place'} in ${district}`);
    }
    return parts.join(' • ');
}

function getCategoryFallbackImage(placeType, category) {
    if (category && CATEGORY_FALLBACK_IMAGES[category]) {
        return CATEGORY_FALLBACK_IMAGES[category];
    }
    if (placeType && CATEGORY_FALLBACK_IMAGES[placeType]) {
        return CATEGORY_FALLBACK_IMAGES[placeType];
    }
    return CATEGORY_FALLBACK_IMAGES.tourist_place;
}

function extractRequestParams(req) {
    const queryFromReq = req && req.query && typeof req.query === 'object' ? { ...req.query } : {};
    if (req && req.url) {
        try {
            const parsedUrl = new URL(req.url, 'http://localhost');
            parsedUrl.searchParams.forEach((value, key) => {
                if (!(key in queryFromReq)) {
                    queryFromReq[key] = value;
                }
            });
        } catch (err) {
            // Ignore malformed URL fallback
        }
    }

    const bodyParams =
        req && req.method === 'POST' && req.body && typeof req.body === 'object' ? req.body : {};

    return {
        ...queryFromReq,
        ...bodyParams
    };
}

function formatPlaceRecord(item, options = {}) {
    if (!item || typeof item !== 'object') return null;
    const name = String(item.title || item.name || '').trim();
    if (!name) return null;

    const district = String(options.district || DEFAULT_DISTRICT).trim() || DEFAULT_DISTRICT;
    const placeType = normalizePlaceType(options.placeType);
    const category = options.category ?? null;
    const includeCategory = Boolean(options.includeCategory);
    const useFallbackImage = Boolean(options.useFallbackImage);

    const address = String(item.address || item.formattedAddress || '').trim();
    const gps =
        item.gps_coordinates && typeof item.gps_coordinates === 'object'
            ? item.gps_coordinates
            : {};

    const rawImage = String(
        item.thumbnailUrl ||
            item.imageUrl ||
            (Array.isArray(item.images) && item.images[0]) ||
            ''
    ).trim();

    const record = {
        district,
        place_type: placeType,
        name,
        area: extractArea(item, address, district),
        address: address || `${district}, Uttar Pradesh, India`,
        pin_code: extractPinCode(address),
        basic_info: buildBasicInfo(item, placeType, district),
        image_url: rawImage || (useFallbackImage ? getCategoryFallbackImage(placeType, category) : null),
        latitude: toFiniteNumber(item.latitude ?? item.lat ?? gps.latitude),
        longitude: toFiniteNumber(item.longitude ?? item.lng ?? item.lon ?? gps.longitude),
        rating: toFiniteNumber(item.rating),
        rating_count: toNullableInt(item.ratingCount ?? item.rating_count ?? item.reviews)
    };

    if (includeCategory) {
        record.category = category;
    }

    return record;
}

async function upsertPlacesToSupabase(fetchFn, supabaseUrl, supabaseSecretKey, places) {
    const cleanSupabaseUrl = String(supabaseUrl).replace(/\/+$/, '');
    const upsertEndpoint = `${cleanSupabaseUrl}/rest/v1/up_places?on_conflict=district,place_type,name`;

    const upsertRes = await fetchFn(upsertEndpoint, {
        method: 'POST',
        headers: {
            apikey: supabaseSecretKey,
            Authorization: `Bearer ${supabaseSecretKey}`,
            'Content-Type': 'application/json',
            Prefer: 'resolution=merge-duplicates,return=representation'
        },
        body: JSON.stringify(places)
    });

    if (!upsertRes.ok) {
        const dbErr = await upsertRes.text().catch(() => '');
        const err = new Error(`Supabase upsert failed with status ${upsertRes.status}`);
        err.statusCode = 502;
        err.details = dbErr.slice(0, 300);
        throw err;
    }

    const upsertedRows = await upsertRes.json().catch(() => null);
    return Array.isArray(upsertedRows) && upsertedRows.length > 0 ? upsertedRows : places;
}

module.exports = {
    DEFAULT_DISTRICT,
    CATEGORY_FALLBACK_IMAGES,
    sendJson,
    setCorsHeaders,
    normalizePlaceType,
    toFiniteNumber,
    toNullableInt,
    extractPinCode,
    extractArea,
    buildBasicInfo,
    getCategoryFallbackImage,
    extractRequestParams,
    formatPlaceRecord,
    upsertPlacesToSupabase
};
