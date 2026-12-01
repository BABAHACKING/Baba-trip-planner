const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { JSDOM } = require('jsdom');

const ROOT_DIR = path.resolve(__dirname, '..');

function runHomeTests() {
    const html = fs.readFileSync(path.join(ROOT_DIR, 'public', 'home.html'), 'utf8');
    // Extract the inline location-selector script that defines stateData, loadDistricts, searchPlaces
    const scriptMatches = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
    const locationScript = scriptMatches
        .map((m) => m[1])
        .find((code) => code.includes('const stateData') && code.includes('function searchPlaces'));

    assert.ok(locationScript, 'Could not find inline location script in public/home.html');

    const dom = new JSDOM(
        `<!DOCTYPE html><html><body>
            <select id="state-select">
                <option value="">Select State</option>
                <option value="Uttar Pradesh">Uttar Pradesh</option>
                <option value="Madhya Pradesh">Madhya Pradesh</option>
            </select>
            <select id="district-select" disabled></select>
        </body></html>`,
        { url: 'http://localhost:3005/home.html', runScripts: 'outside-only' }
    );

    const { window } = dom;
    window.alert = () => {};
    window.startAutoplay = () => {};

    let redirectedUrl = null;
    try {
        // Spy on navigation and disable slideshow autoplay interval in unit JSDOM
        const instrumentedScript = locationScript
            .replace(/window\.location\.href\s*=\s*([^;]+);/g, 'window.__lastRedirect = $1;')
            .replace(/startAutoplay\(\);/g, '');

        vm.runInContext(instrumentedScript, dom.getInternalVMContext());

        // Verify all 75 UP districts exist and are unique
        window.document.getElementById('state-select').value = 'Uttar Pradesh';
        window.loadDistricts();

        const districtSelect = window.document.getElementById('district-select');
        const optionValues = [...districtSelect.options]
            .map((o) => o.value)
            .filter((v) => v !== '');

        assert.strictEqual(
            optionValues.length,
            75,
            `Expected exactly 75 Uttar Pradesh districts, found ${optionValues.length}`
        );
        assert.strictEqual(
            new Set(optionValues).size,
            75,
            'Duplicate district detected in Uttar Pradesh list'
        );
        for (const sample of ['Agra', 'Varanasi', 'Lucknow', 'Prayagraj', 'Sonbhadra', 'Mirzapur', 'Gautam Buddha Nagar', 'Chitrakoot']) {
            assert.ok(optionValues.includes(sample), `Missing UP district: ${sample}`);
        }

        districtSelect.value = 'Gautam Buddha Nagar';
        window.searchPlaces();
        assert.strictEqual(
            window.__lastRedirect,
            'district.html?name=Gautam%20Buddha%20Nagar',
            'Clicking Search on UP district should redirect to district.html?name=<selected_district>'
        );

        console.log('PASS: home.html populates all 75 unique UP districts and redirects Search to district.html?name=...');
    } finally {
        dom.window.close();
    }
}

async function runApiSearchPlaceTests() {
    const searchPlaceHandler = require(path.join(ROOT_DIR, 'api', 'search-place.js'));
    assert.strictEqual(typeof searchPlaceHandler, 'function', 'api/search-place.js should export a function handler');

    // 1. Validation error when query missing
    let capturedStatus = null;
    let capturedBody = null;
    const mockRes = {
        headers: {},
        setHeader(k, v) {
            this.headers[k] = v;
        },
        status(code) {
            capturedStatus = code;
            return this;
        },
        json(payload) {
            capturedBody = payload;
            return payload;
        }
    };

    await searchPlaceHandler(
        { method: 'GET', query: { district: 'Agra', place_type: 'tourist_place' } },
        mockRes,
        {
            serperApiKey: 'test-serper-key',
            supabaseUrl: 'https://example.supabase.co',
            supabaseSecretKey: 'test-secret'
        }
    );
    assert.strictEqual(capturedStatus, 400);
    assert.ok(capturedBody.error);

    // 2. Serper fetch + schema transform + 10-item cap + duplicate removal + Supabase upsert
    const calls = [];
    const fakeSerperPlaces = Array.from({ length: 12 }, (_, idx) => ({
        title: idx === 1 ? 'Taj Mahal' : idx === 0 ? 'Taj Mahal' : `Agra Monument ${idx + 1}`,
        address: `Road ${idx + 1}, Tajganj, Agra, Uttar Pradesh 282001, India`,
        latitude: 27.1751 + idx * 0.001,
        longitude: 78.0421 + idx * 0.001,
        rating: 4.9 - idx * 0.05,
        ratingCount: 10000 - idx * 100,
        category: 'Historical landmark',
        thumbnailUrl: `https://example.com/img-${idx + 1}.jpg`
    }));

    const fakeFetch = async (url, options) => {
        calls.push({ url, options });
        if (url === 'https://google.serper.dev/places') {
            return {
                ok: true,
                status: 200,
                json: async () => ({ places: fakeSerperPlaces })
            };
        }
        if (url.includes('/rest/v1/up_places?on_conflict=district,place_type,name')) {
            const postedRows = JSON.parse(options.body);
            return {
                ok: true,
                status: 201,
                json: async () => postedRows
            };
        }
        throw new Error(`Unexpected fetch URL: ${url}`);
    };

    capturedStatus = null;
    capturedBody = null;
    await searchPlaceHandler(
        {
            method: 'GET',
            query: { query: 'Taj Mahal', district: 'Agra', place_type: 'tourist_place' }
        },
        mockRes,
        {
            serperApiKey: 'test-serper-key',
            supabaseUrl: 'https://example.supabase.co',
            supabaseSecretKey: 'test-secret',
            fetchImpl: fakeFetch
        }
    );

    assert.strictEqual(capturedStatus, 200);
    assert.strictEqual(calls.length, 2, 'Should call Serper then Supabase REST upsert');
    assert.strictEqual(calls[0].options.headers['X-API-KEY'], 'test-serper-key');
    assert.strictEqual(
        calls[1].url,
        'https://example.supabase.co/rest/v1/up_places?on_conflict=district,place_type,name'
    );
    assert.strictEqual(calls[1].options.headers.apikey, 'test-secret');
    assert.strictEqual(calls[1].options.headers.Authorization, 'Bearer test-secret');
    assert.ok(capturedBody.places.length <= 10, 'Should cap Serper places at top 10');
    assert.strictEqual(capturedBody.places.length, 9, 'Should deduplicate duplicate Taj Mahal within top 10');

    const first = capturedBody.places[0];
    assert.deepStrictEqual(Object.keys(first).sort(), [
        'address',
        'area',
        'basic_info',
        'district',
        'image_url',
        'latitude',
        'longitude',
        'name',
        'pin_code',
        'place_type',
        'rating',
        'rating_count'
    ]);
    assert.strictEqual(first.district, 'Agra');
    assert.strictEqual(first.place_type, 'tourist_place');
    assert.strictEqual(first.name, 'Taj Mahal');
    assert.strictEqual(first.area, 'Tajganj');
    assert.strictEqual(first.pin_code, '282001');
    assert.strictEqual(first.latitude, 27.1751);
    assert.strictEqual(first.longitude, 78.0421);
    assert.strictEqual(first.rating, 4.9);
    assert.strictEqual(first.rating_count, 10000);

    // 3. Verify Express server mounts /api/search-place cleanly before 404 handler
    const { createApp } = require(path.join(ROOT_DIR, 'server', 'index.js'));
    const expressApp = createApp();
    const server = await new Promise((resolve) => {
        const s = expressApp.listen(0, '127.0.0.1', () => resolve(s));
    });
    try {
        const port = server.address().port;
        const routeRes = await fetch(`http://127.0.0.1:${port}/api/search-place?district=Agra`);
        assert.strictEqual(
            routeRes.status,
            400,
            'Expected /api/search-place without query to return 400 validation error instead of 404'
        );
        const routeJson = await routeRes.json();
        assert.ok(routeJson.error.includes('Missing required parameter: query'));

        const gdRes = await fetch(`http://127.0.0.1:${port}/api/get-district?name=Agra`);
        assert.notStrictEqual(gdRes.status, 404, 'Express server must mount /api/get-district');
    } finally {
        await new Promise((resolve) => server.close(resolve));
    }

    console.log('PASS: api/search-place.js validates inputs, transforms Serper top-10 schema, and upserts to Supabase');
}

async function runApiGetDistrictTests() {
    const getDistrictHandler = require(path.join(ROOT_DIR, 'api', 'get-district.js'));
    assert.strictEqual(typeof getDistrictHandler, 'function', 'api/get-district.js should export a function handler');

    function createMockRes() {
        const res = {
            headers: {},
            statusCode: null,
            body: null,
            setHeader(k, v) {
                this.headers[k] = v;
            },
            status(code) {
                this.statusCode = code;
                return this;
            },
            json(payload) {
                this.body = payload;
                return payload;
            }
        };
        return res;
    }

    // 1. Complete Cache HIT (count >= 5 with >= 3 hotels & >= 3 restaurants): returns { source: 'cache', places } without calling Serper Maps or AI
    const cachedFive = [
        { district: 'Agra', place_type: 'tourist_place', category: 'heritage_places', name: 'Agra Place 1', image_url: 'https://example.com/cached1.jpg', rating: 4.9 },
        { district: 'Agra', place_type: 'tourist_place', category: 'heritage_places', name: 'Agra Place 2', image_url: 'https://example.com/cached2.jpg', rating: 4.8 },
        { district: 'Agra', place_type: 'tourist_place', category: 'sacred_places', name: 'Agra Place 3', image_url: 'https://example.com/cached3.jpg', rating: 4.7 },
        { district: 'Agra', place_type: 'hotel', category: null, name: 'Agra Grand Hotel 1', image_url: 'https://example.com/h1.jpg', rating: 4.5 },
        { district: 'Agra', place_type: 'hotel', category: null, name: 'Agra Grand Hotel 2', image_url: 'https://example.com/h2.jpg', rating: 4.4 },
        { district: 'Agra', place_type: 'hotel', category: null, name: 'Agra Grand Hotel 3', image_url: 'https://example.com/h3.jpg', rating: 4.3 },
        { district: 'Agra', place_type: 'restaurant', category: null, name: 'Pinch of Spice 1', image_url: 'https://example.com/r1.jpg', rating: 4.6 },
        { district: 'Agra', place_type: 'restaurant', category: null, name: 'Pinch of Spice 2', image_url: 'https://example.com/r2.jpg', rating: 4.5 },
        { district: 'Agra', place_type: 'restaurant', category: null, name: 'Pinch of Spice 3', image_url: 'https://example.com/r3.jpg', rating: 4.4 }
    ];
    const cacheHitCalls = [];
    const hitRes = createMockRes();

    await getDistrictHandler(
        { method: 'GET', query: { name: 'Agra' } },
        hitRes,
        {
            supabaseUrl: 'https://example.supabase.co',
            supabaseSecretKey: 'test-secret',
            serperApiKey: 'test-serper',
            geminiApiKey: 'test-gemini',
            fetchImpl: async (url) => {
                cacheHitCalls.push(url);
                assert.ok(url.includes('/rest/v1/up_places?district=ilike.Agra'));
                return { ok: true, status: 200, json: async () => cachedFive };
            }
        }
    );

    assert.strictEqual(hitRes.statusCode, 200);
    assert.strictEqual(cacheHitCalls.length, 1, 'Cache hit should not call Serper Maps or AI');
    assert.strictEqual(hitRes.body.source, 'cache');
    assert.strictEqual(hitRes.body.places.length, 9);

    // 2. Cache MISS (count < 5): fetches 6 buckets from https://google.serper.dev/maps, strips junk, sets fallback image, upserts
    const missCalls = [];
    const missRes = createMockRes();
    const serperBucketQueries = [];
    let upsertedPayload = null;

    await getDistrictHandler(
        { method: 'GET', query: { name: 'Jhansi' } },
        missRes,
        {
            supabaseUrl: 'https://example.supabase.co',
            supabaseSecretKey: 'test-secret',
            serperApiKey: 'test-serper',
            geminiApiKey: '',
            groqApiKey: '',
            fetchImpl: async (url, options = {}) => {
                missCalls.push(url);
                if (url.includes('/rest/v1/up_places?district=ilike.Jhansi')) {
                    return { ok: true, status: 200, json: async () => [] };
                }
                if (url === 'https://google.serper.dev/maps') {
                    const parsed = JSON.parse(options.body);
                    serperBucketQueries.push(parsed.q);
                    if (parsed.q.includes('temples')) {
                        return {
                            ok: true,
                            status: 200,
                            json: async () => ({
                                places: [
                                    { title: 'Jhansi Mandir', address: 'Sadar Bazar, Jhansi 284001', rating: 4.8, ratingCount: 500, category: 'Hindu temple', latitude: 25.448, longitude: 78.569 },
                                    { title: 'District Public Library', address: 'Civil Lines, Jhansi', category: 'Library', rating: 4.0 },
                                    { title: 'State Bank ATM', address: 'Jhansi', category: 'ATM', rating: 3.5 }
                                ]
                            })
                        };
                    }
                    if (parsed.q.includes('fort monument')) {
                        return {
                            ok: true,
                            status: 200,
                            json: async () => ({
                                places: [
                                    { title: 'Jhansi Fort', address: 'Fort Rd, Jhansi 284002', rating: 4.9, ratingCount: 12000, thumbnailUrl: 'https://example.com/jhansi-fort.jpg', latitude: 25.458, longitude: 78.575 },
                                    { title: 'Bundelkhand Coaching Center', category: 'Coaching center', address: 'Jhansi' },
                                    { title: 'Maharani Medical College', category: 'Medical college', address: 'Jhansi' }
                                ]
                            })
                        };
                    }
                    if (parsed.q.includes('waterfall hill')) {
                        return {
                            ok: true,
                            status: 200,
                            json: async () => ({
                                places: [
                                    { title: 'Parichha Dam Lake', address: 'Parichha, Jhansi 284305', rating: 4.5, category: 'Dam' },
                                    { title: 'District Hospital', category: 'Hospital', address: 'Jhansi' }
                                ]
                            })
                        };
                    }
                    if (parsed.q.includes('parks gardens')) {
                        return {
                            ok: true,
                            status: 200,
                            json: async () => ({
                                places: [
                                    { title: 'Rani Laxmibai Park', address: 'Civil Lines, Jhansi 284001', rating: 4.4, category: 'Park' },
                                    { title: 'St Xavier High School', category: 'School', address: 'Jhansi' }
                                ]
                            })
                        };
                    }
                    if (parsed.q.includes('best hotels')) {
                        return {
                            ok: true,
                            status: 200,
                            json: async () => ({
                                places: [
                                    { title: 'Hotel Jhansi Heritage', address: 'Station Rd, Jhansi 284001', rating: 4.3, category: 'Hotel' },
                                    { title: 'Sunrise Travel Agency', category: 'Travel agency', address: 'Jhansi' }
                                ]
                            })
                        };
                    }
                    return {
                        ok: true,
                        status: 200,
                        json: async () => ({
                            places: [
                                { title: 'Bundeli Kitchen', address: 'Sadar, Jhansi 284001', rating: 4.6, category: 'Restaurant' },
                                { title: 'HDFC Bank Branch', category: 'Bank', address: 'Jhansi' }
                            ]
                        })
                    };
                }
                if (url === 'https://google.serper.dev/images') {
                    const q = JSON.parse(options.body).q;
                    if (q.includes('Jhansi Mandir')) {
                        return {
                            ok: true,
                            status: 200,
                            json: async () => ({
                                images: [{ imageUrl: 'https://lh3.googleusercontent.com/jhansi-mandir-real.jpg' }]
                            })
                        };
                    }
                    return { ok: true, status: 200, json: async () => ({ images: [] }) };
                }
                if (url.startsWith('https://en.wikipedia.org/api/rest_v1/page/summary/')) {
                    if (decodeURIComponent(url).includes('Rani Laxmibai Park Jhansi')) {
                        return {
                            ok: true,
                            status: 200,
                            json: async () => ({
                                thumbnail: { source: 'https://upload.wikimedia.org/wikipedia/commons/rani-park.jpg' }
                            })
                        };
                    }
                    return { ok: false, status: 404, json: async () => ({}) };
                }
                if (url.startsWith('https://en.wikipedia.org/w/api.php')) {
                    if (decodeURIComponent(url).includes('Rani Laxmibai Park')) {
                        return {
                            ok: true,
                            status: 200,
                            json: async () => ({
                                query: { search: [{ title: 'Rani Laxmibai Park Jhansi' }] }
                            })
                        };
                    }
                    return { ok: true, status: 200, json: async () => ({ query: { search: [] } }) };
                }
                if (url === 'https://example.supabase.co/rest/v1/up_places?on_conflict=district,place_type,name') {
                    upsertedPayload = JSON.parse(options.body);
                    return { ok: true, status: 201, json: async () => upsertedPayload };
                }
                throw new Error(`Unexpected fetch URL in get-district test: ${url}`);
            }
        }
    );

    assert.strictEqual(missRes.statusCode, 200);
    assert.strictEqual(missRes.body.source, 'serper');
    assert.strictEqual(serperBucketQueries.length, 6, 'Should fetch all 6 category buckets from https://google.serper.dev/maps');
    assert.ok(Array.isArray(upsertedPayload) && upsertedPayload.length === 6, 'All junk items must be filtered leaving the 6 valid listings');
    const jhansiMandir = upsertedPayload.find((p) => p.name === 'Jhansi Mandir');
    assert.strictEqual(jhansiMandir.category, 'sacred_places');
    assert.strictEqual(jhansiMandir.image_url, 'https://lh3.googleusercontent.com/jhansi-mandir-real.jpg', 'Missing thumbnailUrl should fetch real photo from Serper /images');
    const raniPark = upsertedPayload.find((p) => p.name === 'Rani Laxmibai Park');
    assert.strictEqual(raniPark.image_url, 'https://upload.wikimedia.org/wikipedia/commons/rani-park.jpg', 'Wikipedia Search -> REST summary should fill photo when Serper /images is empty');
    const parichhaDam = upsertedPayload.find((p) => p.name === 'Parichha Dam Lake');
    assert.ok(parichhaDam.image_url.startsWith('https://images.unsplash.com/'), 'When Serper and Wikipedia both miss, fallback to category Unsplash image');
    assert.ok(!parichhaDam.image_url.includes('1564507592333'), 'Must never reuse Taj Mahal fallback image across all cards');
    const jhansiFort = upsertedPayload.find((p) => p.name === 'Jhansi Fort');
    assert.strictEqual(jhansiFort.image_url, 'https://example.com/jhansi-fort.jpg', 'Existing thumbnailUrl should be preserved');

    // 3. Jaipur 0 hotels & 0 restaurants (Supabase + Serper both return 0 stays/restaurants) -> Gemini 2.5 Flash PRIMARY generates 6 hotels & 6 restaurants with Wikipedia/distinct images, Maps URLs, and upserts to Supabase
    const jaipurRes = createMockRes();
    let jaipurGeminiConfig = null;
    let jaipurGroqCalled = false;
    let jaipurUpserted = null;
    await getDistrictHandler(
        { method: 'GET', query: { name: 'jaipur' } },
        jaipurRes,
        {
            supabaseUrl: 'https://example.supabase.co',
            supabaseSecretKey: 'test-secret',
            serperApiKey: 'test-serper',
            geminiApiKey: 'test-gemini-key',
            groqApiKey: 'test-groq-key',
            bypassModelCache: true,
            fetchImpl: async (url, options = {}) => {
                if (url.includes('/rest/v1/up_places?district=ilike.Jaipur')) {
                    return { ok: true, status: 200, json: async () => [] };
                }
                if (url === 'https://google.serper.dev/maps') {
                    const parsed = JSON.parse(options.body);
                    if (parsed.q.includes('historical fort')) {
                        return { ok: true, status: 200, json: async () => ({ places: [{ title: 'Hawa Mahal', address: 'Badi Choupad, Jaipur', rating: 4.7 }] }) };
                    }
                    // Hotels and Restaurants buckets return empty [] from Serper!
                    return { ok: true, status: 200, json: async () => ({ places: [] }) };
                }
                if (url === 'https://google.serper.dev/images') {
                    return { ok: true, status: 200, json: async () => ({ images: [] }) };
                }
                if (url.startsWith('https://en.wikipedia.org/api/rest_v1/page/summary/Hawa')) {
                    return { ok: true, status: 200, json: async () => ({ thumbnail: { source: 'https://upload.wikimedia.org/wikipedia/commons/hawa-mahal.jpg' } }) };
                }
                if (url.startsWith('https://en.wikipedia.org/api/rest_v1/page/summary/') || url.startsWith('https://en.wikipedia.org/w/api.php')) {
                    return { ok: true, status: 200, json: async () => ({ query: { search: [] } }) };
                }
                if (url.startsWith('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=test-gemini-key')) {
                    jaipurGeminiConfig = JSON.parse(options.body).generationConfig;
                    return {
                        ok: true,
                        status: 200,
                        json: async () => ({
                            candidates: [
                                {
                                    content: {
                                        parts: [
                                            {
                                                text: JSON.stringify({
                                                    hotels: Array.from({ length: 6 }, (_, i) => ({
                                                        name: `Jaipur Heritage Stay ${i + 1}`,
                                                        area: 'Bani Park',
                                                        address: `Road ${i + 1}, Bani Park, Jaipur 302016`,
                                                        basic_info: `Popular budget stay #${i + 1} (~₹1,500/night)`,
                                                        rating: 4.5 - i * 0.05
                                                    })),
                                                    restaurants: Array.from({ length: 6 }, (_, i) => ({
                                                        name: `Jaipur Spice Cafe ${i + 1}`,
                                                        area: 'MI Road',
                                                        address: `MI Road, Jaipur 302001`,
                                                        basic_info: `Authentic Rajasthani thali & snacks #${i + 1}`,
                                                        rating: 4.6 - i * 0.05
                                                    }))
                                                })
                                            }
                                        ]
                                    }
                                }
                            ]
                        })
                    };
                }
                if (url.startsWith('https://api.groq.com')) {
                    jaipurGroqCalled = true;
                    throw new Error('Groq should not be called when primary Gemini 2.5 Flash succeeds');
                }
                if (url === 'https://example.supabase.co/rest/v1/up_places?on_conflict=district,place_type,name') {
                    jaipurUpserted = JSON.parse(options.body);
                    return { ok: true, status: 201, json: async () => jaipurUpserted };
                }
                throw new Error(`Unexpected URL in Jaipur stays/food fallback test: ${url}`);
            }
        }
    );

    assert.strictEqual(jaipurRes.statusCode, 200);
    assert.strictEqual(jaipurGroqCalled, false, 'Gemini 2.5 Flash primary should handle stays & restaurants without calling Groq');
    assert.strictEqual(jaipurGeminiConfig.responseMimeType, 'application/json');
    assert.strictEqual(jaipurGeminiConfig.maxOutputTokens, 4096);
    assert.ok(Array.isArray(jaipurUpserted) && jaipurUpserted.length >= 12, 'Gemini-generated hotels & restaurants must be upserted into Supabase up_places');
    const jaipurHotels = jaipurRes.body.places.filter((p) => p.place_type === 'hotel');
    const jaipurRestaurants = jaipurRes.body.places.filter((p) => p.place_type === 'restaurant');
    assert.strictEqual(jaipurHotels.length, 6, 'Gemini must generate 6 hotels when < 3 exist');
    assert.strictEqual(jaipurRestaurants.length, 6, 'Gemini must generate 6 restaurants when < 3 exist');
    assert.ok(jaipurHotels.every((h) => h.google_maps_url && h.google_maps_url.includes('google.com/maps')), 'Every AI hotel must include a Google Maps URL');
    assert.ok(jaipurRestaurants.every((r) => r.google_maps_url && r.google_maps_url.includes('google.com/maps')), 'Every AI restaurant must include a Google Maps URL');
    assert.strictEqual(new Set(jaipurHotels.map((h) => h.image_url)).size, 6, 'All 6 fallback hotels must have distinct Unsplash photos (no duplicates)');
    assert.strictEqual(new Set(jaipurRestaurants.map((r) => r.image_url)).size, 6, 'All 6 fallback restaurants must have distinct Unsplash photos (no duplicates)');

    // 4. Partial cache (< 3 hotels OR < 3 restaurants, e.g. Kasol with 5 attractions + 1 hotel + 1 restaurant) triggers Gemini backfill + Supabase upsert
    const kasolRes = createMockRes();
    let kasolUpserted = null;
    await getDistrictHandler(
        { method: 'GET', query: { name: 'kasol' } },
        kasolRes,
        {
            supabaseUrl: 'https://example.supabase.co',
            supabaseSecretKey: 'test-secret',
            serperApiKey: '',
            geminiApiKey: 'test-gemini-key',
            groqApiKey: '',
            fetchImpl: async (url, options = {}) => {
                if (url.includes('/rest/v1/up_places?district=ilike.Kasol')) {
                    return {
                        ok: true,
                        status: 200,
                        json: async () => [
                            { district: 'Kasol', place_type: 'tourist_place', name: 'Parvati River' },
                            { district: 'Kasol', place_type: 'tourist_place', name: 'Chalal Trail' },
                            { district: 'Kasol', place_type: 'tourist_place', name: 'Manikaran Sahib' },
                            { district: 'Kasol', place_type: 'tourist_place', name: 'Tosh Village' },
                            { district: 'Kasol', place_type: 'tourist_place', name: 'Kheerganga Trek' },
                            { district: 'Kasol', place_type: 'hotel', name: 'Existing Stay Only 1' },
                            { district: 'Kasol', place_type: 'restaurant', name: 'Existing Cafe Only 1' }
                        ]
                    };
                }
                if (url.startsWith('https://en.wikipedia.org/')) {
                    return { ok: true, status: 200, json: async () => ({ query: { search: [] } }) };
                }
                if (url.startsWith('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=test-gemini-key')) {
                    return {
                        ok: true,
                        status: 200,
                        json: async () => ({
                            candidates: [
                                {
                                    content: {
                                        parts: [
                                            {
                                                text: JSON.stringify({
                                                    hotels: Array.from({ length: 6 }, (_, i) => ({
                                                        name: `Kasol Hostel ${i + 1}`,
                                                        area: 'Chalal Road',
                                                        address: `Chalal Road, Kasol 175105`,
                                                        basic_info: `Riverside backpacker stay (~₹800/night)`,
                                                        rating: 4.5
                                                    })),
                                                    restaurants: Array.from({ length: 6 }, (_, i) => ({
                                                        name: `Kasol Cafe ${i + 1}`,
                                                        area: 'Old Kasol',
                                                        address: `Main Market, Kasol 175105`,
                                                        basic_info: `Israeli & Himachali cafe (~₹300/person)`,
                                                        rating: 4.6
                                                    }))
                                                })
                                            }
                                        ]
                                    }
                                }
                            ]
                        })
                    };
                }
                if (url === 'https://example.supabase.co/rest/v1/up_places?on_conflict=district,place_type,name') {
                    kasolUpserted = JSON.parse(options.body);
                    return { ok: true, status: 201, json: async () => kasolUpserted };
                }
                throw new Error(`Unexpected URL in Kasol partial-cache backfill test: ${url}`);
            }
        }
    );

    assert.strictEqual(kasolRes.statusCode, 200);
    assert.ok(kasolRes.body.places.filter((p) => p.place_type === 'hotel').length >= 6);
    assert.ok(kasolRes.body.places.filter((p) => p.place_type === 'restaurant').length >= 6);
    assert.strictEqual(kasolUpserted.length, 12, 'Should upsert 6 Gemini hotels + 6 Gemini restaurants when < 3 existed in Supabase');

    console.log('PASS: api/get-district.js supports Supabase cache-first (3+ stays/restaurants), Gemini 2.5 Flash primary, Serper, Wikipedia images & AI backfill');
}

async function runDistrictHtmlTests() {
    const html = fs.readFileSync(path.join(ROOT_DIR, 'public', 'district.html'), 'utf8');

    assert.ok(
        html.includes('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2'),
        'district.html must include Supabase JS CDN v2'
    );
    assert.ok(
        html.includes('https://iebxvulmtmlzwohlomiw.supabase.co'),
        'district.html must include the configured Supabase URL'
    );
    assert.ok(
        html.includes('sb_publishable_KlxC5OxeP9k0owpJZl6o-w_PFZCapw9'),
        'district.html must include the publishable key'
    );

    const supabaseMockRows = [
        {
            district: 'Agra',
            place_type: 'tourist_place',
            category: 'heritage_places',
            name: 'Taj Mahal',
            area: 'Tajganj',
            address: 'Dharmapuri, Forest Colony, Tajganj, Agra, Uttar Pradesh 282001',
            pin_code: '282001',
            basic_info: 'UNESCO World Heritage ivory-white marble mausoleum.',
            image_url: 'https://example.com/taj.jpg',
            latitude: 27.1751,
            longitude: 78.0421,
            rating: 4.9,
            rating_count: 152400
        },
        {
            district: 'Agra',
            place_type: 'tourist_place',
            category: 'sacred_places',
            name: 'Mankameshwar Temple',
            area: 'Rawatpara',
            address: 'Rawatpara, Mantola, Agra, Uttar Pradesh 282003',
            pin_code: '282003',
            basic_info: 'Ancient Lord Shiva temple in the heart of Agra.',
            image_url: 'https://example.com/mankameshwar.jpg',
            latitude: 27.184,
            longitude: 78.019,
            rating: 4.8,
            rating_count: 14200
        },
        {
            district: 'Agra',
            place_type: 'tourist_place',
            category: 'waterfalls_mountains',
            name: 'Keetham Lake & Falls Ridge',
            area: 'Sikandra',
            address: 'NH-19 Sur Sarovar, Sikandra, Agra, Uttar Pradesh 282007',
            pin_code: '282007',
            basic_info: 'Scenic woodland ridge and waterfront sanctuary.',
            image_url: 'https://example.com/keetham.jpg',
            latitude: 27.251,
            longitude: 77.842,
            rating: 4.4,
            rating_count: 3400
        },
        {
            district: 'Agra',
            place_type: 'tourist_place',
            category: 'parks_malls',
            name: 'Mehtab Bagh Park',
            area: 'Nagla Devjit',
            address: 'Nagla Devjit, Agra, Uttar Pradesh 282001',
            pin_code: '282001',
            basic_info: 'Moonlight riverside garden overlooking Taj Mahal.',
            image_url: 'https://example.com/mehtab.jpg',
            latitude: 27.179,
            longitude: 78.042,
            rating: 4.6,
            rating_count: 19200
        },
        {
            district: 'Agra',
            place_type: 'hotel',
            name: 'The Oberoi Amarvilas',
            area: 'Taj East Gate',
            address: 'Taj East Gate Rd, Paktola, Tajganj, Agra, Uttar Pradesh 282001',
            pin_code: '282001',
            basic_info: '5-star luxury hotel with Taj views.',
            image_url: 'https://example.com/oberoi.jpg',
            latitude: 27.1678,
            longitude: 78.0491,
            rating: 4.8,
            rating_count: 5200
        }
    ];

    let searchFilterTerm = '';
    const apiFallbackCalls = [];
    const getDistrictCalls = [];
    let supabaseFromCalls = 0;

    const createDomForUrl = (pageUrl, resolveDelayMs = 0) => {
        const dom = new JSDOM(html, {
            url: pageUrl,
            runScripts: 'dangerously',
            beforeParse(win) {
                win.supabase = {
                    createClient(url, key) {
                        assert.strictEqual(url, 'https://iebxvulmtmlzwohlomiw.supabase.co');
                        assert.strictEqual(key, 'sb_publishable_KlxC5OxeP9k0owpJZl6o-w_PFZCapw9');
                        return {
                            from(table) {
                                assert.strictEqual(table, 'up_places');
                                supabaseFromCalls += 1;
                                const state = { district: '', placeType: null, category: null, orFilter: null };
                                const builder = {
                                    select() {
                                        return builder;
                                    },
                                    ilike(col, val) {
                                        if (col === 'district') state.district = val;
                                        return builder;
                                    },
                                    eq(col, val) {
                                        if (col === 'place_type') state.placeType = val;
                                        if (col === 'category') state.category = val;
                                        return builder;
                                    },
                                    or(expr) {
                                        state.orFilter = expr;
                                        return builder;
                                    },
                                    order() {
                                        let rows = supabaseMockRows.filter(
                                            (r) => r.district.toLowerCase() === state.district.toLowerCase()
                                        );
                                        if (state.placeType) {
                                            rows = rows.filter((r) => r.place_type === state.placeType);
                                        }
                                        if (state.category) {
                                            rows = rows.filter((r) => (r.category || '').toLowerCase() === state.category.toLowerCase());
                                        }
                                        if (state.orFilter) {
                                            const term = searchFilterTerm.toLowerCase();
                                            rows = rows.filter((r) =>
                                                `${r.name} ${r.area} ${r.address} ${r.basic_info}`
                                                    .toLowerCase()
                                                    .includes(term)
                                            );
                                        }
                                        return Promise.resolve({ data: rows, error: null });
                                    }
                                };
                                return builder;
                            }
                        };
                    }
                };
                win.fetch = async (fetchUrl) => {
                    if (String(fetchUrl).startsWith('/api/get-district')) {
                        getDistrictCalls.push(fetchUrl);
                        if (resolveDelayMs > 0) {
                            await new Promise((r) => setTimeout(r, resolveDelayMs));
                        }
                        const parsed = new URL(fetchUrl, 'http://localhost:3005');
                        const targetDistrict = (parsed.searchParams.get('name') || 'Varanasi').toLowerCase();
                        const rows = supabaseMockRows.filter((r) => r.district.toLowerCase() === targetDistrict);
                        return {
                            ok: true,
                            status: 200,
                            json: async () => ({ source: 'cache', district: targetDistrict, places: rows })
                        };
                    }
                    apiFallbackCalls.push(fetchUrl);
                    return {
                        ok: true,
                        status: 200,
                        json: async () => ({
                            places: [
                                {
                                    district: 'Agra',
                                    place_type: 'restaurant',
                                    name: 'Pinch Of Spice',
                                    area: 'Fatehabad Road',
                                    address: '23/453 Opposite Hotel Orient Taj, Fatehabad Rd, Agra 282001',
                                    pin_code: '282001',
                                    basic_info: 'North Indian & Mughlai dining.',
                                    image_url: 'https://example.com/pinch.jpg',
                                    latitude: 27.161,
                                    longitude: 78.055,
                                    rating: 4.5,
                                    rating_count: 8900
                                }
                            ]
                        })
                    };
                };
            }
        });
        return dom;
    };

    let defaultDom;
    let agraDom;
    try {
        // Test 1: Default ?name fallback -> Varanasi & single clean back button
        defaultDom = createDomForUrl('http://localhost:3005/district.html');
        await new Promise((r) => setTimeout(r, 40));
        const backButtons = defaultDom.window.document.querySelectorAll('.back-btn, .floating-back-btn');
        assert.strictEqual(backButtons.length, 1, 'Expected strictly one back button');
        assert.strictEqual(backButtons[0].textContent.trim(), '← Back', 'Back button should read exactly "← Back"');
        assert.ok(!defaultDom.window.document.body.textContent.includes('← ←'), 'Must not contain double arrows');
        assert.strictEqual(
            defaultDom.window.document.getElementById('district-hero-title').textContent,
            'Varanasi',
            'Default district should be Varanasi when ?name= is omitted'
        );

        // Test 2: ?name=Agra uses /api/get-district with spinner ("Exploring Agra..."), renders tabs & cards, and supports live search
        supabaseFromCalls = 0;
        getDistrictCalls.length = 0;
        agraDom = createDomForUrl('http://localhost:3005/district.html?name=Agra', 35);
        await new Promise((r) => setTimeout(r, 10));

        const doc = agraDom.window.document;
        assert.ok(doc.querySelector('.district-spinner'), 'Loading spinner must appear while fetching /api/get-district');
        assert.ok(
            doc.getElementById('district-cards-grid').textContent.includes('Exploring Agra...'),
            'Loading state must show "Exploring Agra..."'
        );

        await new Promise((r) => setTimeout(r, 80));
        assert.strictEqual(getDistrictCalls.length, 1, 'Page load must fetch /api/get-district?name=Agra');
        assert.strictEqual(getDistrictCalls[0], '/api/get-district?name=Agra');
        assert.strictEqual(supabaseFromCalls, 0, 'Initial page load must use /api/get-district rather than direct Supabase query');
        assert.strictEqual(doc.getElementById('district-hero-title').textContent, 'Agra');
        const chipsRow = doc.getElementById('tourist-category-chips');
        assert.ok(!chipsRow.classList.contains('is-hidden'), 'Category chips should be visible under Tourist Places tab');

        const chipBtns = [...chipsRow.querySelectorAll('.category-chip-btn')];
        assert.deepStrictEqual(
            chipBtns.map((b) => b.getAttribute('data-category')),
            ['all', 'sacred_places', 'heritage_places', 'waterfalls_mountains', 'parks_malls']
        );

        const cards = doc.querySelectorAll('.place-card');
        assert.strictEqual(cards.length, 4, 'Should show all 4 Agra tourist_places initially');

        // Verify ONLY ONE rating badge per card (no duplicate rating pill)
        assert.strictEqual(
            doc.querySelectorAll('.rating-floating-badge').length,
            0,
            'Floating duplicate rating badge must be removed'
        );
        assert.strictEqual(
            cards[0].querySelectorAll('.district-card-rating-inline').length,
            1,
            'Expected strictly 1 rating badge per card'
        );
        assert.strictEqual(
            (cards[0].textContent.match(/⭐/g) || []).length,
            1,
            'Star icon / rating text should render exactly once per card'
        );

        // Verify Unsplash onerror fallback attribute, referrerpolicy="no-referrer", loading="lazy" and runtime error swap on card <img>
        const heroImg = doc.getElementById('district-hero-image');
        assert.strictEqual(heroImg.getAttribute('referrerpolicy'), 'no-referrer');
        assert.strictEqual(heroImg.getAttribute('loading'), 'lazy');
        const cardImg = cards[0].querySelector('.place-card-image img');
        assert.strictEqual(cardImg.getAttribute('referrerpolicy'), 'no-referrer');
        assert.strictEqual(cardImg.getAttribute('loading'), 'lazy');
        assert.ok(
            cardImg.getAttribute('onerror') && cardImg.getAttribute('onerror').includes('images.unsplash.com'),
            'Card <img> must declare an Unsplash onerror fallback'
        );
        cardImg.dispatchEvent(new agraDom.window.Event('error'));
        assert.ok(
            cardImg.src.startsWith('https://images.unsplash.com/'),
            `Expected img.src to switch to Unsplash fallback on error, got ${cardImg.src}`
        );

        // Verify filtering across all 4 Tourist Places category chips
        doc.querySelector('[data-category="sacred_places"]').click();
        assert.strictEqual(doc.querySelectorAll('.place-card').length, 1);
        assert.ok(doc.querySelector('.place-card').textContent.includes('Mankameshwar Temple'));

        doc.querySelector('[data-category="heritage_places"]').click();
        assert.strictEqual(doc.querySelectorAll('.place-card').length, 1);
        assert.ok(doc.querySelector('.place-card').textContent.includes('Taj Mahal'));

        doc.querySelector('[data-category="waterfalls_mountains"]').click();
        assert.strictEqual(doc.querySelectorAll('.place-card').length, 1);
        assert.ok(doc.querySelector('.place-card').textContent.includes('Keetham Lake & Falls Ridge'));

        doc.querySelector('[data-category="parks_malls"]').click();
        assert.strictEqual(doc.querySelectorAll('.place-card').length, 1);
        assert.ok(doc.querySelector('.place-card').textContent.includes('Mehtab Bagh Park'));

        doc.querySelector('[data-category="all"]').click();
        assert.strictEqual(doc.querySelectorAll('.place-card').length, 4);

        const tajCard = doc.querySelectorAll('.place-card')[0];
        const cardText = tajCard.textContent;
        assert.ok(cardText.includes('Taj Mahal'));
        assert.ok(cardText.includes('Tajganj'));
        assert.ok(cardText.includes('Dharmapuri, Forest Colony'));
        assert.ok(cardText.includes('UNESCO World Heritage'));
        assert.ok(cardText.includes('⭐ 4.9 (152,400)'));
        assert.ok(cardText.includes('Start My Trip'));

        const mapLink = tajCard.querySelector('.card-btn-map');
        assert.strictEqual(mapLink.getAttribute('href'), 'https://www.google.com/maps?q=27.1751,78.0421');

        // Switch to Hotels tab -> displays Oberoi and hides tourist category chips
        const hotelTab = doc.querySelector('[data-place-type="hotel"]');
        hotelTab.click();
        assert.ok(chipsRow.classList.contains('is-hidden'), 'Tourist category chips must hide on Hotels tab');
        assert.strictEqual(doc.querySelectorAll('.place-card').length, 1);
        assert.ok(doc.querySelector('.place-card').textContent.includes('The Oberoi Amarvilas'));

        // Switch to Restaurants tab & search for "Pinch Of Spice" (missing in Supabase -> triggers /api/search-place)
        const restTab = doc.querySelector('[data-place-type="restaurant"]');
        restTab.click();
        searchFilterTerm = 'Pinch Of Spice';
        doc.getElementById('place-search-input').value = 'Pinch Of Spice';
        doc.getElementById('district-search-form').dispatchEvent(
            new agraDom.window.Event('submit', { bubbles: true, cancelable: true })
        );

        await new Promise((r) => setTimeout(r, 60));
        assert.strictEqual(apiFallbackCalls.length, 1, 'Should invoke /api/search-place when Supabase returns 0 matches');
        assert.ok(apiFallbackCalls[0].includes('query=Pinch%20Of%20Spice'));
        assert.ok(apiFallbackCalls[0].includes('district=Agra'));
        assert.ok(apiFallbackCalls[0].includes('place_type=restaurant'));
        assert.ok(doc.querySelector('.place-card').textContent.includes('Pinch Of Spice'));

        console.log('PASS: district.html UI, single Back button, Supabase query, tabs, cards, and /api/search-place fallback verified');
    } finally {
        if (defaultDom) defaultDom.window.close();
        if (agraDom) agraDom.window.close();
    }
}

(async function main() {
    runHomeTests();
    await runApiSearchPlaceTests();
    await runApiGetDistrictTests();
    await runDistrictHtmlTests();
})().catch((err) => {
    console.error('TEST FAILURE:', err);
    process.exit(1);
});
