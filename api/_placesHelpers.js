const DEFAULT_DISTRICT = 'Varanasi';
const VALID_PLACE_TYPES = new Set(['tourist_place', 'hotel', 'restaurant']);
const SERPER_MAPS_URL = 'https://google.serper.dev/maps';
const SERPER_IMAGES_URL = 'https://google.serper.dev/images';
const WIKIPEDIA_SUMMARY_URL = 'https://en.wikipedia.org/api/rest_v1/page/summary/';
const WIKIPEDIA_SEARCH_URL = 'https://en.wikipedia.org/w/api.php';
const JUNK_KEYWORD_PATTERN =
    /\b(library|libraries|school|schools|college|colleges|hospital|hospitals|travel\s+agency|travel\s+agencies|coaching|bank|banks|atm)\b/i;

const CATEGORY_FALLBACK_IMAGE_POOLS = {
    sacred_places: [
        'https://images.unsplash.com/photo-1561361513-2d000a50f0dc?auto=format&fit=crop&w=900&q=80',
        'https://images.unsplash.com/photo-1582510003544-4d00b7f74220?auto=format&fit=crop&w=900&q=80',
        'https://images.unsplash.com/photo-1609766857041-ed402ea8069a?auto=format&fit=crop&w=900&q=80',
        'https://images.unsplash.com/photo-1577083552431-6e5fd01988ec?auto=format&fit=crop&w=900&q=80'
    ],
    heritage_places: [
        'https://images.unsplash.com/photo-1599661046289-e31897846e41?auto=format&fit=crop&w=900&q=80',
        'https://images.unsplash.com/photo-1477587458883-47145ed94245?auto=format&fit=crop&w=900&q=80',
        'https://images.unsplash.com/photo-1599661046827-dacff0c0f09a?auto=format&fit=crop&w=900&q=80',
        'https://images.unsplash.com/photo-1585135497273-1a86b09fe70e?auto=format&fit=crop&w=900&q=80'
    ],
    waterfalls_mountains: [
        'https://images.unsplash.com/photo-1432405972618-c60b0225b8f9?auto=format&fit=crop&w=900&q=80',
        'https://images.unsplash.com/photo-1506744038136-46273834b3fb?auto=format&fit=crop&w=900&q=80',
        'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=900&q=80',
        'https://images.unsplash.com/photo-1519681393784-d120267933ba?auto=format&fit=crop&w=900&q=80'
    ],
    parks_malls: [
        'https://images.unsplash.com/photo-1585320806297-9794b3e4eeae?auto=format&fit=crop&w=900&q=80',
        'https://images.unsplash.com/photo-1519331379826-f10be5486c6f?auto=format&fit=crop&w=900&q=80',
        'https://images.unsplash.com/photo-1596422846543-75c6fc197f07?auto=format&fit=crop&w=900&q=80'
    ],
    hotel: [
        'https://images.unsplash.com/photo-1566073771259-6a8506099945?auto=format&fit=crop&w=900&q=80',
        'https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?auto=format&fit=crop&w=900&q=80',
        'https://images.unsplash.com/photo-1542314831-068cd1dbfeeb?auto=format&fit=crop&w=900&q=80',
        'https://images.unsplash.com/photo-1618773928121-c32242e63f39?auto=format&fit=crop&w=900&q=80',
        'https://images.unsplash.com/photo-1590490360182-c33d57733427?auto=format&fit=crop&w=900&q=80',
        'https://images.unsplash.com/photo-1578683010236-d716f9a3f461?auto=format&fit=crop&w=900&q=80'
    ],
    restaurant: [
        'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=900&q=80',
        'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?auto=format&fit=crop&w=900&q=80',
        'https://images.unsplash.com/photo-1552566626-52f8b828add9?auto=format&fit=crop&w=900&q=80',
        'https://images.unsplash.com/photo-1585937421612-70a008356fbe?auto=format&fit=crop&w=900&q=80',
        'https://images.unsplash.com/photo-1514933651103-005eec06c04b?auto=format&fit=crop&w=900&q=80',
        'https://images.unsplash.com/photo-1559339352-11d035aa65de?auto=format&fit=crop&w=900&q=80'
    ],
    tourist_place: [
        'https://images.unsplash.com/photo-1599661046289-e31897846e41?auto=format&fit=crop&w=900&q=80',
        'https://images.unsplash.com/photo-1524492412937-b28074a5d7da?auto=format&fit=crop&w=900&q=80',
        'https://images.unsplash.com/photo-1587474260584-136574528ed5?auto=format&fit=crop&w=900&q=80',
        'https://images.unsplash.com/photo-1548013146-72479768bada?auto=format&fit=crop&w=900&q=80',
        'https://images.unsplash.com/photo-1626621341517-bbf3d9990a23?auto=format&fit=crop&w=900&q=80',
        'https://images.unsplash.com/photo-1593693397690-362cb9666fc2?auto=format&fit=crop&w=900&q=80'
    ]
};

const CATEGORY_FALLBACK_IMAGES = Object.fromEntries(
    Object.entries(CATEGORY_FALLBACK_IMAGE_POOLS).map(([key, pool]) => [key, pool[0]])
);

const wikipediaImageCache = new Map();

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

function toTitleCase(value) {
    return String(value || '')
        .trim()
        .replace(/\s+/g, ' ')
        .split(' ')
        .filter(Boolean)
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
        .join(' ');
}

function hashSeed(seed) {
    if (typeof seed === 'number' && Number.isFinite(seed)) {
        return Math.abs(Math.floor(seed));
    }
    const str = String(seed || '');
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i);
        h = (h * 16777619) >>> 0;
    }
    return h;
}

function getCategoryFallbackImage(placeType, category, seed = '', usedUrls = null) {
    const pool =
        (category && CATEGORY_FALLBACK_IMAGE_POOLS[category]) ||
        (placeType && CATEGORY_FALLBACK_IMAGE_POOLS[placeType]) ||
        CATEGORY_FALLBACK_IMAGE_POOLS.tourist_place;

    const startOffset = hashSeed(seed) % pool.length;
    if (usedUrls && typeof usedUrls.has === 'function') {
        for (let i = 0; i < pool.length; i++) {
            const candidate = pool[(startOffset + i) % pool.length];
            if (!usedUrls.has(candidate)) {
                usedUrls.add(candidate);
                return candidate;
            }
        }
    }

    const picked = pool[startOffset];
    if (usedUrls && typeof usedUrls.add === 'function') {
        usedUrls.add(picked);
    }
    return picked;
}

function buildGoogleMapsSearchUrl(name, district = '', area = '') {
    const parts = [name];
    if (area && String(area).toLowerCase() !== String(district || '').toLowerCase()) {
        parts.push(area);
    }
    if (district) {
        parts.push(district);
    }
    const query = parts.filter(Boolean).join(' ').trim();
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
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
        address: address || options.addressFallback || `${district}, Uttar Pradesh, India`,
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

async function fetchSerperImage(fetchFn, serperApiKey, placeName, district) {
    if (!serperApiKey || !placeName || typeof fetchFn !== 'function') {
        return null;
    }
    try {
        const query = [placeName, district, 'India'].filter(Boolean).join(' ');
        const res = await fetchFn(SERPER_IMAGES_URL, {
            method: 'POST',
            headers: {
                'X-API-KEY': serperApiKey,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                q: query,
                gl: 'in',
                hl: 'en',
                num: 3
            })
        });
        if (!res.ok) return null;
        const json = await res.json().catch(() => ({}));
        const images = Array.isArray(json.images) ? json.images : [];
        for (const img of images) {
            const candidate = img && (img.imageUrl || img.thumbnailUrl);
            if (typeof candidate === 'string' && candidate.trim().startsWith('http')) {
                return candidate.trim();
            }
        }
        return null;
    } catch (err) {
        return null;
    }
}

async function fetchWikipediaSummaryThumbnail(fetchFn, title) {
    const cleanTitle = String(title || '').trim();
    if (!cleanTitle || typeof fetchFn !== 'function') return null;

    const res = await fetchFn(`${WIKIPEDIA_SUMMARY_URL}${encodeURIComponent(cleanTitle)}`, {
        method: 'GET',
        headers: {
            Accept: 'application/json',
            'User-Agent': 'IndiaTouristPlanner/1.0'
        }
    });
    if (!res || !res.ok) return null;

    const json = await res.json().catch(() => null);
    if (!json || json.type === 'disambiguation') return null;

    const thumb =
        (json.thumbnail && json.thumbnail.source) ||
        (json.originalimage && json.originalimage.source) ||
        '';
    return typeof thumb === 'string' && thumb.trim().startsWith('http') ? thumb.trim() : null;
}

async function fetchWikipediaImage(fetchFn, placeName, city = '') {
    const cleanName = String(placeName || '').trim();
    const cleanCity = String(city || '').trim();
    if (!cleanName || typeof fetchFn !== 'function') return null;

    const useCache = fetchFn === global.fetch;
    const cacheKey = `${cleanName.toLowerCase()}|${cleanCity.toLowerCase()}`;
    if (useCache && wikipediaImageCache.has(cacheKey)) {
        return wikipediaImageCache.get(cacheKey);
    }

    try {
        // 1. Direct Wikipedia REST API summary lookup for exact place/monument title
        let imgUrl = await fetchWikipediaSummaryThumbnail(fetchFn, cleanName);

        // 2. Fallback to Wikipedia Search API with city context if direct title missed
        if (!imgUrl) {
            const searchQuery = [cleanName, cleanCity].filter(Boolean).join(' ').trim();
            const searchUrl =
                `${WIKIPEDIA_SEARCH_URL}?action=query&list=search` +
                `&srsearch=${encodeURIComponent(searchQuery)}&format=json&srlimit=1`;

            const searchRes = await fetchFn(searchUrl, {
                method: 'GET',
                headers: {
                    Accept: 'application/json',
                    'User-Agent': 'IndiaTouristPlanner/1.0'
                }
            });

            if (searchRes && searchRes.ok) {
                const searchJson = await searchRes.json().catch(() => null);
                const topHit =
                    searchJson &&
                    searchJson.query &&
                    Array.isArray(searchJson.query.search) &&
                    searchJson.query.search[0];
                if (topHit && topHit.title) {
                    imgUrl = await fetchWikipediaSummaryThumbnail(fetchFn, topHit.title);
                }
            }
        }

        if (useCache) {
            wikipediaImageCache.set(cacheKey, imgUrl || null);
        }
        return imgUrl || null;
    } catch (err) {
        return null;
    }
}

/**
 * Resolves a real photo: Serper /images -> Wikipedia REST & Search API -> unique category Unsplash fallback.
 */
async function fetchRealImage(placeName, city = '', type = 'tourist_place', options = {}) {
    const fetchFn = options.fetchFn || options.fetchImpl || global.fetch;
    const serperApiKey =
        options.serperApiKey !== undefined ? options.serperApiKey : process.env.SERPER_API_KEY;
    const normalizedType = normalizePlaceType(type);
    const seed = options.seed !== undefined ? options.seed : `${placeName || ''}|${city || ''}`;

    if (typeof fetchFn === 'function') {
        if (!options.skipSerper && serperApiKey) {
            const serperImg = await fetchSerperImage(fetchFn, serperApiKey, placeName, city);
            if (serperImg) return serperImg;
        }

        const wikiImg = await fetchWikipediaImage(fetchFn, placeName, city);
        if (wikiImg) return wikiImg;
    }

    if (options.allowNullFallback) {
        return null;
    }
    return getCategoryFallbackImage(normalizedType, options.category || null, seed, options.usedFallbacks || null);
}

async function fetchSerperMapsBucket(fetchFn, serperApiKey, bucket, district, options = {}) {
    const res = await fetchFn(SERPER_MAPS_URL, {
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

    const maxClean = Number.isFinite(bucket.limit) && bucket.limit > 0 ? bucket.limit : null;
    const scanSlice = maxClean ? rawPlaces : rawPlaces.slice(0, 10);
    const cleanItems = [];

    for (const item of scanSlice) {
        if (maxClean && cleanItems.length >= maxClean) break;
        if (isJunkPlace(item)) continue;
        cleanItems.push(item);
    }

    const usedFallbacks = options.usedFallbacks instanceof Set ? options.usedFallbacks : new Set();

    const cleanPlaces = await Promise.all(
        cleanItems.map(async (item, idx) => {
            const formatted = formatPlaceRecord(item, {
                district,
                placeType: bucket.placeType,
                category: bucket.category ?? null,
                includeCategory: options.includeCategory !== undefined ? Boolean(options.includeCategory) : false,
                useFallbackImage: false,
                addressFallback: options.addressFallback
            });
            if (!formatted) return null;

            if (!formatted.image_url) {
                formatted.image_url = await fetchRealImage(formatted.name, district, bucket.placeType, {
                    fetchFn,
                    serperApiKey,
                    category: bucket.category ?? null,
                    seed: `${idx}|${formatted.name}|${district}`,
                    usedFallbacks,
                    allowNullFallback: options.useFallbackImage === false
                });
            }
            return formatted;
        })
    );

    return { ok: true, places: cleanPlaces.filter(Boolean) };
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

module.exports = {
    DEFAULT_DISTRICT,
    SERPER_MAPS_URL,
    SERPER_IMAGES_URL,
    WIKIPEDIA_SUMMARY_URL,
    WIKIPEDIA_SEARCH_URL,
    JUNK_KEYWORD_PATTERN,
    CATEGORY_FALLBACK_IMAGE_POOLS,
    CATEGORY_FALLBACK_IMAGES,
    sendJson,
    setCorsHeaders,
    normalizePlaceType,
    toFiniteNumber,
    toNullableInt,
    toTitleCase,
    extractPinCode,
    extractArea,
    buildBasicInfo,
    getCategoryFallbackImage,
    buildGoogleMapsSearchUrl,
    extractRequestParams,
    formatPlaceRecord,
    upsertPlacesToSupabase,
    isJunkPlace,
    fetchSerperImage,
    fetchWikipediaImage,
    fetchRealImage,
    fetchSerperMapsBucket,
    mergeAndDeduplicatePlaces
};
