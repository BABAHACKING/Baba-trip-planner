const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const ROOT_DIR = path.resolve(__dirname, '..');

function createMockRes() {
    return {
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
}

async function runFetchRealImageTests() {
    const { fetchRealImage, CATEGORY_FALLBACK_IMAGE_POOLS } = require(path.join(
        ROOT_DIR,
        'api',
        '_placesHelpers.js'
    ));

    // 1. Direct Serper /images match when SERPER_API_KEY succeeds
    const serperPhoto = await fetchRealImage('Hawa Mahal', 'Jaipur', 'tourist_place', {
        serperApiKey: 'test-serper',
        fetchFn: async (url) => {
            assert.strictEqual(url, 'https://google.serper.dev/images');
            return {
                ok: true,
                status: 200,
                json: async () => ({ images: [{ imageUrl: 'https://serper.example/hawa-mahal.jpg' }] })
            };
        }
    });
    assert.strictEqual(serperPhoto, 'https://serper.example/hawa-mahal.jpg');

    // 2. Falls back to free Wikipedia REST API when Serper is missing or returns empty
    const wikiDirectUrl = await fetchRealImage('Hawa Mahal', 'Jaipur', 'tourist_place', {
        serperApiKey: '',
        fetchFn: async (url) => {
            assert.strictEqual(url, 'https://en.wikipedia.org/api/rest_v1/page/summary/Hawa%20Mahal');
            return {
                ok: true,
                status: 200,
                json: async () => ({ thumbnail: { source: 'https://upload.wikimedia.org/hawa.jpg' } })
            };
        }
    });
    assert.strictEqual(wikiDirectUrl, 'https://upload.wikimedia.org/hawa.jpg');

    // 3. Falls back to Wikipedia Search API -> REST summary when exact title returns 404
    const wikiSearchUrls = [];
    const wikiSearchUrl = await fetchRealImage('Amber Fort', 'Jaipur', 'tourist_place', {
        serperApiKey: '',
        fetchFn: async (url) => {
            wikiSearchUrls.push(url);
            if (url === 'https://en.wikipedia.org/api/rest_v1/page/summary/Amber%20Fort') {
                return { ok: false, status: 404, json: async () => ({}) };
            }
            if (url.startsWith('https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=Amber%20Fort%20Jaipur')) {
                return {
                    ok: true,
                    status: 200,
                    json: async () => ({ query: { search: [{ title: 'Amer Fort' }] } })
                };
            }
            if (url === 'https://en.wikipedia.org/api/rest_v1/page/summary/Amer%20Fort') {
                return {
                    ok: true,
                    status: 200,
                    json: async () => ({ thumbnail: { source: 'https://upload.wikimedia.org/amer-fort.jpg' } })
                };
            }
            throw new Error(`Unexpected URL in Wikipedia search test: ${url}`);
        }
    });
    assert.strictEqual(wikiSearchUrl, 'https://upload.wikimedia.org/amer-fort.jpg');
    assert.strictEqual(wikiSearchUrls.length, 3);

    // 4. Category Unsplash fallback picks distinct non-Taj-Mahal images across cards
    const usedFallbacks = new Set();
    const img1 = await fetchRealImage('Unknown Place A', 'Jaipur', 'tourist_place', {
        serperApiKey: '',
        usedFallbacks,
        fetchFn: async () => ({ ok: false, status: 404, json: async () => ({}) })
    });
    const img2 = await fetchRealImage('Unknown Place B', 'Jaipur', 'tourist_place', {
        serperApiKey: '',
        usedFallbacks,
        fetchFn: async () => ({ ok: false, status: 404, json: async () => ({}) })
    });
    assert.ok(img1.startsWith('https://images.unsplash.com/'));
    assert.ok(img2.startsWith('https://images.unsplash.com/'));
    assert.notStrictEqual(img1, img2, 'Fallback cards must not repeat identical Unsplash URLs');
    assert.ok(!img1.includes('1564507592333') && !img2.includes('1564507592333'), 'Must never repeat Taj Mahal default');
    assert.ok(CATEGORY_FALLBACK_IMAGE_POOLS.tourist_place.includes(img1));

    console.log('PASS: fetchRealImage supports Serper -> Wikipedia REST -> Wikipedia Search -> distinct Unsplash fallbacks');
}

async function runApiPlanTripTests() {
    const planTripHandler = require(path.join(ROOT_DIR, 'api', 'plan-trip.js'));
    assert.strictEqual(typeof planTripHandler, 'function', 'api/plan-trip.js must export a function handler');

    // 1. Validation & HTTP method checks
    const getRes = createMockRes();
    await planTripHandler({ method: 'GET' }, getRes, { groqApiKey: 'test-groq' });
    assert.strictEqual(getRes.statusCode, 405);

    const missingDestRes = createMockRes();
    await planTripHandler(
        { method: 'POST', body: { startingCity: 'Delhi', days: 3, people: 2, budgetPerPerson: 5000 } },
        missingDestRes,
        { groqApiKey: 'test-groq' }
    );
    assert.strictEqual(missingDestRes.statusCode, 400);

    // 2. Full orchestration with Supabase realPlaces, Open-Meteo geocoding+forecast, and Groq llama-3.3-70b-versatile
    const fetchCalls = [];
    let groqRequestBody = null;

    const fakeFetch = async (url, options = {}) => {
        fetchCalls.push(url);
        if (url.includes('/rest/v1/up_places?district=ilike.Varanasi')) {
            return {
                ok: true,
                status: 200,
                json: async () => [
                    {
                        district: 'Varanasi',
                        place_type: 'tourist_place',
                        category: 'sacred_places',
                        name: 'Kashi Vishwanath Temple',
                        area: 'Vishwanath Gali',
                        address: 'Lahori Tola, Varanasi 221001',
                        latitude: 25.3109,
                        longitude: 83.0107,
                        rating: 4.9,
                        rating_count: 95000
                    },
                    {
                        district: 'Varanasi',
                        place_type: 'hotel',
                        name: 'Zostel Varanasi',
                        area: 'Assi Ghat',
                        address: 'Assi Ghat Rd, Varanasi 221005',
                        latitude: 25.288,
                        longitude: 83.005,
                        rating: 4.6,
                        rating_count: 1800
                    },
                    {
                        district: 'Varanasi',
                        place_type: 'restaurant',
                        name: 'Kashi Chat Bhandar',
                        area: 'Godowlia',
                        address: 'Godowlia Chowk, Varanasi 221001',
                        latitude: 25.307,
                        longitude: 83.008,
                        rating: 4.5,
                        rating_count: 14000
                    }
                ]
            };
        }
        if (url.startsWith('https://geocoding-api.open-meteo.com/v1/search?name=Varanasi&count=1')) {
            return {
                ok: true,
                status: 200,
                json: async () => ({
                    results: [{ name: 'Varanasi', admin1: 'Uttar Pradesh', country: 'India', latitude: 25.3176, longitude: 82.9739 }]
                })
            };
        }
        if (url.startsWith('https://api.open-meteo.com/v1/forecast')) {
            assert.ok(url.includes('daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto'));
            return {
                ok: true,
                status: 200,
                json: async () => ({
                    timezone: 'Asia/Kolkata',
                    daily: {
                        time: ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06'],
                        temperature_2m_max: [27, 28, 26, 27, 29, 28],
                        temperature_2m_min: [13, 14, 12, 13, 14, 15],
                        precipitation_probability_max: [0, 5, 10, 0, 5, 10]
                    }
                })
            };
        }
        if (url === 'https://api.groq.com/openai/v1/models') {
            assert.strictEqual(options.headers.Authorization, 'Bearer test-groq-key');
            return {
                ok: true,
                status: 200,
                json: async () => ({
                    data: [
                        { id: 'whisper-large-v3', active: true },
                        { id: 'playai-tts', active: true },
                        { id: 'llama-guard-3-8b', active: true },
                        { id: 'canopylabs/orpheus-v1-english', active: true },
                        { id: 'meta-llama/llama-4-scout-17b-16e-instruct', active: true },
                        { id: 'llama-3.1-8b-instant', active: true }
                    ]
                })
            };
        }
        if (url === 'https://api.groq.com/openai/v1/chat/completions') {
            groqRequestBody = JSON.parse(options.body);
            assert.strictEqual(groqRequestBody.model, 'meta-llama/llama-4-scout-17b-16e-instruct');
            assert.strictEqual(groqRequestBody.max_tokens, 3000, 'Groq fallback Llama models must use max_tokens: 3000');
            assert.strictEqual(groqRequestBody.response_format, undefined, 'Must not pass response_format json_object to Groq');
            assert.ok(groqRequestBody.messages[0].content.includes('concise'), 'System prompt must ask for concise descriptions');
            return {
                ok: true,
                status: 200,
                json: async () => ({
                    choices: [
                        {
                            message: {
                                content: JSON.stringify({
                                    summary: 'Spiritual 3-day budget Varanasi circuit. Cool nights (13°C) — pack a light jacket.',
                                    transport: [
                                        { mode: 'Overnight Express Train (Sleeper)', route: 'New Delhi (NDLS) → Varanasi Jn (BSB)', estimatedCostPerPerson: 480, notes: 'Shiv Ganga Express / Kashi Vishwanath Express' },
                                        { mode: 'Shared E-Rickshaw / Auto', route: 'Local ghats & Godowlia transit', estimatedCostPerPerson: 300, notes: 'Walk narrow lanes' }
                                    ],
                                    budgetBreakdown: {
                                        transport: 1200,
                                        stay: 1400,
                                        food: 1100,
                                        activities: 500,
                                        buffer: 300,
                                        totalPerPerson: 4500,
                                        totalGroup: 13500
                                    },
                                    days: [
                                        {
                                            day: 1,
                                            title: 'Sacred Ghats & Vishwanath Darshan',
                                            morning: 'Dawn boat ride at Assi Ghat & temple walk to Kashi Vishwanath Temple',
                                            afternoon: 'Local snacks & Vishwanath Corridor tour',
                                            evening: 'Evening Ganga Aarti at Dashashwamedh Ghat',
                                            places: [
                                                { name: 'Kashi Vishwanath Temple', area: 'Vishwanath Gali', description: 'Sacred Jyotirlinga complex' },
                                                { name: 'Dashashwamedh Ghat', area: 'Old Varanasi', description: 'Iconic evening Ganga Aarti steps' }
                                            ],
                                            restaurant: { name: 'Kashi Chat Bhandar', dish: 'Tamatar Chaat', pricePerPerson: 180, area: 'Godowlia' },
                                            foodSpot: 'Kashi Chat Bhandar (₹180)',
                                            stayTip: 'Zostel Varanasi dormitory near Assi Ghat (~₹650/night)'
                                        },
                                        {
                                            day: 2,
                                            title: 'Sarnath Heritage & Riverfront',
                                            morning: 'Shared auto to Sarnath Dhamek Stupa & museum',
                                            afternoon: 'Monastery gardens & Sankat Mochan visit',
                                            evening: 'Manikarnika & Banarasi bazaar walk',
                                            places: [
                                                { name: 'Dhamek Stupa', area: 'Sarnath', description: 'Ancient Buddhist stupa' }
                                            ],
                                            restaurant: { name: 'Blue Lassi', dish: 'Pomegranate Lassi', pricePerPerson: 150, area: 'Kachori Gali' },
                                            foodSpot: 'Blue Lassi & local thali (₹220)',
                                            stayTip: 'Stay another night near Assi Ghat'
                                        },
                                        {
                                            day: 3,
                                            title: 'Sunrise Walk & Departure',
                                            morning: 'Ramnagar Fort & final chai by Ganga',
                                            afternoon: 'Pack & catch afternoon train to Delhi',
                                            evening: 'Overnight journey home',
                                            places: [
                                                { name: 'Ramnagar Fort', area: 'Ramnagar', description: 'Riverside 18th-century sandstone fort' }
                                            ],
                                            restaurant: { name: 'Deena Chat Bhandar', dish: 'Kachori Sabzi', pricePerPerson: 120, area: 'Luxa Road' },
                                            foodSpot: 'Godowlia Kachori Sabzi (₹120)',
                                            stayTip: 'Checkout by 11:00 AM'
                                        }
                                    ]
                                })
                            }
                        }
                    ]
                })
            };
        }
        if (url.startsWith('https://en.wikipedia.org/api/rest_v1/page/summary/')) {
            const title = decodeURIComponent(url.split('/page/summary/')[1] || '');
            return {
                ok: true,
                status: 200,
                json: async () => ({
                    thumbnail: { source: `https://upload.wikimedia.org/wiki/${encodeURIComponent(title)}.jpg` }
                })
            };
        }
        if (url.startsWith('https://en.wikipedia.org/w/api.php')) {
            return { ok: true, status: 200, json: async () => ({ query: { search: [] } }) };
        }
        throw new Error(`Unexpected URL in plan-trip test: ${url}`);
    };

    planTripHandler.resetCachedGroqModel();
    const okRes = createMockRes();
    await planTripHandler(
        {
            method: 'POST',
            body: {
                startingCity: 'Delhi',
                destination: 'Varanasi',
                days: 3,
                people: 3,
                budgetPerPerson: 5000,
                groupType: 'Friends',
                vibe: 'Spiritual'
            }
        },
        okRes,
        {
            supabaseUrl: 'https://example.supabase.co',
            supabaseSecretKey: 'test-secret',
            geminiApiKey: '',
            groqApiKey: 'test-groq-key',
            fetchImpl: fakeFetch
        }
    );

    assert.strictEqual(okRes.statusCode, 200);
    assert.strictEqual(okRes.body.weather.available, true);
    assert.strictEqual(okRes.body.weather.daily.length, 5, 'Open-Meteo daily forecast should include 5 days');
    assert.strictEqual(okRes.body.realPlaces.length, 3);
    assert.strictEqual(okRes.body.itinerary.budgetBreakdown.totalPerPerson, 4500);
    assert.strictEqual(okRes.body.itinerary.budgetBreakdown.totalGroup, 13500);
    assert.strictEqual(okRes.body.itinerary.days.length, 3);
    assert.strictEqual(okRes.body.itinerary.days[0].places.length, 2, 'Day 1 must contain AI places array');
    assert.ok(okRes.body.itinerary.days[0].places[0].image_url.startsWith('https://upload.wikimedia.org/'), 'Day place must be enriched with Wikipedia thumbnail');
    assert.ok(okRes.body.itinerary.days[0].places[0].google_maps_url.includes('google.com/maps/search'), 'Day place must include Google Maps search URL');
    assert.strictEqual(okRes.body.itinerary.days[0].restaurant.name, 'Kashi Chat Bhandar');
    assert.strictEqual(okRes.body.itinerary.days[0].restaurant.pricePerPerson, 180);
    assert.ok(okRes.body.itinerary.days[0].restaurant.google_maps_url.includes('google.com/maps/search'));
    assert.ok(groqRequestBody.messages[1].content.includes('Kashi Vishwanath Temple'));

    // Verify module-level model caching avoids re-fetching /openai/v1/models on second request
    const cachedCallUrls = [];
    const secondOkRes = createMockRes();
    await planTripHandler(
        {
            method: 'POST',
            body: { startingCity: 'Delhi', destination: 'Manali', days: 2, people: 2, budgetPerPerson: 5000 }
        },
        secondOkRes,
        {
            supabaseUrl: '',
            supabaseSecretKey: '',
            serperApiKey: '',
            geminiApiKey: '',
            groqApiKey: 'test-groq-key',
            fetchImpl: async (url, options = {}) => {
                cachedCallUrls.push(url);
                if (url.startsWith('https://geocoding-api.open-meteo.com')) {
                    return { ok: true, status: 200, json: async () => ({ results: [] }) };
                }
                if (url.startsWith('https://en.wikipedia.org/')) {
                    return { ok: true, status: 200, json: async () => ({ query: { search: [] } }) };
                }
                if (url === 'https://api.groq.com/openai/v1/chat/completions') {
                    assert.strictEqual(JSON.parse(options.body).model, 'meta-llama/llama-4-scout-17b-16e-instruct');
                    return {
                        ok: true,
                        status: 200,
                        json: async () => ({
                            choices: [{ message: { content: JSON.stringify({ summary: 'Cached model!', transport: [], budgetBreakdown: { transport: 1000, stay: 1500, food: 1000, activities: 500, buffer: 200 }, days: [{ day: 1 }, { day: 2 }] }) } }]
                        })
                    };
                }
                throw new Error(`Unexpected URL (should have used cached Groq model): ${url}`);
            }
        }
    );
    assert.strictEqual(secondOkRes.statusCode, 200);
    assert.ok(!cachedCallUrls.includes('https://api.groq.com/openai/v1/models'), 'Second call must reuse cached model ID');

    // 3. Express mounts POST /api/plan-trip before 404 fallback
    const { createApp } = require(path.join(ROOT_DIR, 'server', 'index.js'));
    const expressApp = createApp();
    const server = await new Promise((resolve) => {
        const s = expressApp.listen(0, '127.0.0.1', () => resolve(s));
    });
    try {
        const port = server.address().port;
        const routeRes = await fetch(`http://127.0.0.1:${port}/api/plan-trip`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({})
        });
        assert.strictEqual(routeRes.status, 400, 'Express /api/plan-trip must validate inputs rather than 404');
    } finally {
        await new Promise((resolve) => server.close(resolve));
    }

    // 4. Verify non-chat & qwen filtering and preference order (llama-4 > llama-3 > llama > gpt-oss > gemma; skip qwen)
    assert.deepStrictEqual(
        planTripHandler.rankGroqChatModels({
            data: [
                { id: 'whisper-large-v3-turbo' },
                { id: 'playai-tts' },
                { id: 'canopylabs/orpheus-v1-english' },
                { id: 'meta-llama/llama-guard-4-12b' },
                { id: 'nomic-embed-text' },
                { id: 'llama-3.2-90b-vision-preview' },
                { id: 'qwen-qwq-32b' },
                { id: 'qwen/qwen3-32b' },
                { id: 'gemma2-9b-it' },
                { id: 'openai/gpt-oss-120b' }
            ]
        }),
        ['openai/gpt-oss-120b', 'gemma2-9b-it'],
        'qwen models must be skipped completely so Groq fallback never truncates at 1000 tokens'
    );
    assert.strictEqual(
        planTripHandler.selectPreferredGroqModel({
            data: [{ id: 'qwen/qwen3-32b' }, { id: 'mixtral-chat' }, { id: 'gemma2-9b-it' }, { id: 'llama-3.3-70b-versatile' }]
        }),
        'llama-3.3-70b-versatile'
    );
    assert.strictEqual(
        planTripHandler.selectPreferredGroqModel({
            data: [{ id: 'whisper-large-v3' }, { id: 'qwen/qwen3-32b' }, { id: 'mixtral-chat' }]
        }),
        'mixtral-chat',
        'qwen must never be selected'
    );

    // 4b. Verify 429 rate_limit_exceeded fallback across up to 3 models
    planTripHandler.resetCachedGroqModel();
    const rateLimitModelsTried = [];
    const rateLimitOkRes = createMockRes();
    await planTripHandler(
        {
            method: 'POST',
            body: { startingCity: 'Delhi', destination: 'Manali', days: 2, people: 2, budgetPerPerson: 5000 }
        },
        rateLimitOkRes,
        {
            supabaseUrl: '',
            supabaseSecretKey: '',
            serperApiKey: '',
            geminiApiKey: '',
            groqApiKey: 'test-groq-key',
            fetchImpl: async (url, options = {}) => {
                if (url.startsWith('https://geocoding-api.open-meteo.com')) {
                    return { ok: true, status: 200, json: async () => ({ results: [] }) };
                }
                if (url.startsWith('https://en.wikipedia.org/')) {
                    return { ok: true, status: 200, json: async () => ({ query: { search: [] } }) };
                }
                if (url === 'https://api.groq.com/openai/v1/models') {
                    return {
                        ok: true,
                        status: 200,
                        json: async () => ({
                            data: [
                                { id: 'llama-4-maverick', active: true },
                                { id: 'llama-3.3-70b-versatile', active: true },
                                { id: 'openai/gpt-oss-120b', active: true },
                                { id: 'qwen/qwen3-32b', active: true }
                            ]
                        })
                    };
                }
                if (url === 'https://api.groq.com/openai/v1/chat/completions') {
                    const reqBody = JSON.parse(options.body);
                    rateLimitModelsTried.push(reqBody.model);
                    if (rateLimitModelsTried.length < 3) {
                        return {
                            ok: false,
                            status: 429,
                            text: async () => '{"error":{"message":"OTPM Limit 1000","code":"rate_limit_exceeded"}}'
                        };
                    }
                    return {
                        ok: true,
                        status: 200,
                        json: async () => ({
                            choices: [{ message: { content: JSON.stringify({ summary: '3rd model succeeded!', transport: [], budgetBreakdown: { transport: 1000, stay: 1500, food: 1000, activities: 500, buffer: 200 }, days: [{ day: 1 }, { day: 2 }], recommendedPlaces: [] }) } }]
                        })
                    };
                }
                throw new Error(`Unexpected URL in 429 test: ${url}`);
            }
        }
    );
    assert.strictEqual(rateLimitOkRes.statusCode, 200);
    assert.deepStrictEqual(rateLimitModelsTried, ['llama-4-maverick', 'llama-3.3-70b-versatile', 'openai/gpt-oss-120b']);

    // Verify 429 gives up cleanly after max 3 models if all rate-limited
    planTripHandler.resetCachedGroqModel();
    const maxedModelsTried = [];
    const maxedRes = createMockRes();
    await planTripHandler(
        {
            method: 'POST',
            body: { startingCity: 'Delhi', destination: 'Goa', days: 1, people: 1, budgetPerPerson: 5000 }
        },
        maxedRes,
        {
            supabaseUrl: '',
            supabaseSecretKey: '',
            serperApiKey: '',
            geminiApiKey: '',
            groqApiKey: 'test-groq-key',
            fetchImpl: async (url, options = {}) => {
                if (url.startsWith('https://geocoding-api.open-meteo.com')) {
                    return { ok: true, status: 200, json: async () => ({ results: [] }) };
                }
                if (url === 'https://api.groq.com/openai/v1/models') {
                    return {
                        ok: true,
                        status: 200,
                        json: async () => ({
                            data: [
                                { id: 'llama-4-scout', active: true },
                                { id: 'llama-3.3-70b-versatile', active: true },
                                { id: 'openai/gpt-oss-120b', active: true },
                                { id: 'gemma2-9b-it', active: true }
                            ]
                        })
                    };
                }
                if (url === 'https://api.groq.com/openai/v1/chat/completions') {
                    maxedModelsTried.push(JSON.parse(options.body).model);
                    return {
                        ok: false,
                        status: 429,
                        text: async () => '{"error":{"message":"rate_limit_exceeded"}}'
                    };
                }
                throw new Error(`Unexpected URL in max-3 429 test: ${url}`);
            }
        }
    );
    assert.strictEqual(maxedModelsTried.length, 3, 'Should retry at most 3 models on 429');
    assert.strictEqual(maxedRes.statusCode, 502);
    assert.ok(maxedRes.body.error.includes('429'));

    // 5. Verify stale cached model 404 triggers fresh /models discovery & exact error text reporting if still failing
    const errRes = createMockRes();
    const rawGroqErrText = '{"error":{"message":"The model does not exist","type":"invalid_request_error","code":"model_not_found"}}';
    let modelsRefetchedCount = 0;
    await planTripHandler(
        {
            method: 'POST',
            body: { startingCity: 'Delhi', destination: 'Agra', days: 1, people: 1, budgetPerPerson: 3000 }
        },
        errRes,
        {
            supabaseUrl: '',
            supabaseSecretKey: '',
            serperApiKey: '',
            geminiApiKey: '',
            groqApiKey: 'test-groq-key',
            fetchImpl: async (url) => {
                if (url.startsWith('https://geocoding-api.open-meteo.com')) {
                    return { ok: true, status: 200, json: async () => ({ results: [] }) };
                }
                if (url === 'https://api.groq.com/openai/v1/models') {
                    modelsRefetchedCount += 1;
                    return {
                        ok: true,
                        status: 200,
                        json: async () => ({ data: [{ id: 'llama-3.1-8b-instant', active: true }] })
                    };
                }
                if (url === 'https://api.groq.com/openai/v1/chat/completions') {
                    return { ok: false, status: 404, text: async () => rawGroqErrText };
                }
                throw new Error(`Unexpected URL: ${url}`);
            }
        }
    );
    assert.strictEqual(modelsRefetchedCount, 1, '404 on cached model should refresh /models once');
    assert.strictEqual(errRes.statusCode, 502);
    assert.ok(
        errRes.body.error.includes('404') && errRes.body.error.includes(rawGroqErrText),
        'Returned JSON error message must include exact text from response.text()'
    );

    // 6. Auto-Fill on First Visit for any Indian city (< 3 rows in Supabase + SERPER_API_KEY)
    planTripHandler.resetCachedGroqModel();
    const autoFillSerperQueries = [];
    let autoFillUpsertedRows = null;
    let autoFillGroqUserPrompt = '';
    const autoFillRes = createMockRes();

    await planTripHandler(
        {
            method: 'POST',
            body: {
                startingCity: 'Delhi',
                destination: 'Manali',
                days: 3,
                people: 2,
                budgetPerPerson: 7000,
                groupType: 'Friends',
                vibe: 'Adventure'
            }
        },
        autoFillRes,
        {
            supabaseUrl: 'https://example.supabase.co',
            supabaseSecretKey: 'test-secret',
            serperApiKey: 'test-serper-key',
            geminiApiKey: '',
            groqApiKey: 'test-groq-key',
            fetchImpl: async (url, options = {}) => {
                if (url.includes('/rest/v1/up_places?district=ilike.Manali')) {
                    return { ok: true, status: 200, json: async () => [] };
                }
                if (url === 'https://google.serper.dev/maps') {
                    assert.strictEqual(options.headers['X-API-KEY'], 'test-serper-key');
                    const parsed = JSON.parse(options.body);
                    autoFillSerperQueries.push(parsed.q);
                    if (parsed.q.startsWith('top tourist places in Manali')) {
                        return {
                            ok: true,
                            status: 200,
                            json: async () => ({
                                places: [
                                    { title: 'Hadimba Devi Temple', address: 'Dhungri, Manali 175131', rating: 4.8, ratingCount: 55000, thumbnailUrl: 'https://example.com/hadimba.jpg', latitude: 32.248, longitude: 77.181 },
                                    { title: 'Manali Public Library', category: 'Library', address: 'Mall Rd, Manali' },
                                    { title: 'Solang Valley', address: 'Burwa, Manali 175131', rating: 4.7, ratingCount: 41000, latitude: 32.316, longitude: 77.157 },
                                    { title: 'Jogini Waterfall', address: 'Vashisht, Manali', rating: 4.7 },
                                    { title: 'Manu Temple', address: 'Old Manali', rating: 4.6 },
                                    { title: 'Rohtang Pass', address: 'Leh Manali Hwy', rating: 4.8 },
                                    { title: 'Vashisht Hot Springs', address: 'Vashisht, Manali', rating: 4.5 },
                                    { title: 'Beas Riverfront Walk', address: 'Manali', rating: 4.4 }
                                ]
                            })
                        };
                    }
                    if (parsed.q.startsWith('best hotels in Manali')) {
                        return {
                            ok: true,
                            status: 200,
                            json: async () => ({
                                places: [
                                    { title: 'Zostel Manali', address: 'Old Manali 175131', rating: 4.6, ratingCount: 2200, latitude: 32.256, longitude: 77.184 },
                                    { title: 'Govt High School Manali', category: 'School', address: 'Manali' },
                                    { title: 'Mountain Travel Agency', category: 'Travel agency', address: 'Manali' },
                                    { title: 'The Himalayan', address: 'Hadimba Rd, Manali', rating: 4.7 },
                                    { title: 'Johnson Lodge', address: 'Circuit House Rd, Manali', rating: 4.5 },
                                    { title: 'Snow Valley Resorts', address: 'Log Huts Area, Manali', rating: 4.4 },
                                    { title: 'Extra 5th Hotel', address: 'Manali', rating: 4.1 }
                                ]
                            })
                        };
                    }
                    return {
                        ok: true,
                        status: 200,
                        json: async () => ({
                            places: [
                                { title: 'Cafe 1947', address: 'Old Manali 175131', rating: 4.5, ratingCount: 6800, latitude: 32.254, longitude: 77.183 },
                                { title: 'State Bank ATM Manali', category: 'ATM', address: 'Mall Rd' },
                                { title: 'Mission Hospital Manali', category: 'Hospital', address: 'Mall Rd' },
                                { title: 'Drifters Cafe', address: 'Manu Temple Rd, Manali', rating: 4.6 },
                                { title: 'Johnson Bar & Restaurant', address: 'Circuit House Rd, Manali', rating: 4.5 },
                                { title: 'The Lazy Dog Lounge', address: 'Old Manali', rating: 4.4 },
                                { title: 'Extra 5th Restaurant', address: 'Manali', rating: 4.0 }
                            ]
                        })
                    };
                }
                if (url === 'https://google.serper.dev/images') {
                    const imgQuery = JSON.parse(options.body).q;
                    if (imgQuery.includes('Solang Valley')) {
                        return {
                            ok: true,
                            status: 200,
                            json: async () => ({
                                images: [{ imageUrl: 'https://lh3.googleusercontent.com/solang-real.jpg' }]
                            })
                        };
                    }
                    return { ok: true, status: 200, json: async () => ({ images: [] }) };
                }
                if (url.startsWith('https://en.wikipedia.org/')) {
                    return { ok: true, status: 200, json: async () => ({ query: { search: [] } }) };
                }
                if (url === 'https://example.supabase.co/rest/v1/up_places?on_conflict=district,place_type,name') {
                    autoFillUpsertedRows = JSON.parse(options.body);
                    return { ok: true, status: 201, json: async () => autoFillUpsertedRows };
                }
                if (url.startsWith('https://geocoding-api.open-meteo.com')) {
                    return { ok: true, status: 200, json: async () => ({ results: [{ name: 'Manali', admin1: 'Himachal Pradesh', country: 'India', latitude: 32.24, longitude: 77.19 }] }) };
                }
                if (url.startsWith('https://api.open-meteo.com')) {
                    return { ok: true, status: 200, json: async () => ({ timezone: 'Asia/Kolkata', daily: { time: ['2026-12-01'], temperature_2m_max: [12], temperature_2m_min: [1], precipitation_probability_max: [10] } }) };
                }
                if (url === 'https://api.groq.com/openai/v1/models') {
                    return { ok: true, status: 200, json: async () => ({ data: [{ id: 'llama-3.3-70b-versatile', active: true }] }) };
                }
                if (url === 'https://api.groq.com/openai/v1/chat/completions') {
                    autoFillGroqUserPrompt = JSON.parse(options.body).messages[1].content;
                    return {
                        ok: true,
                        status: 200,
                        json: async () => ({
                            choices: [{ message: { content: JSON.stringify({ summary: 'Manali adventure!', transport: [], budgetBreakdown: { transport: 2000, stay: 2000, food: 1500, activities: 500, buffer: 500 }, days: [{ day: 1, title: 'Old Manali' }, { day: 2, title: 'Solang' }, { day: 3, title: 'Cafes' }] }) } }]
                        })
                    };
                }
                throw new Error(`Unexpected URL in Auto-Fill test: ${url}`);
            }
        }
    );

    assert.strictEqual(autoFillRes.statusCode, 200);
    assert.strictEqual(autoFillSerperQueries.length, 3, 'Should execute 3 parallel Serper Maps queries on cache miss (< 3 rows)');
    assert.ok(autoFillSerperQueries.includes('top tourist places in Manali India'));
    assert.ok(autoFillSerperQueries.includes('best hotels in Manali India'));
    assert.ok(autoFillSerperQueries.includes('best restaurants cafes in Manali India'));
    assert.strictEqual(autoFillUpsertedRows.length, 14, 'Should persist 6 tourist places + 4 hotels + 4 restaurants cleanly (filtering out junk)');
    assert.strictEqual(autoFillRes.body.realPlaces.length, 14);
    assert.strictEqual(autoFillRes.body.realPlaces.filter((p) => p.place_type === 'tourist_place').length, 6);
    assert.strictEqual(autoFillRes.body.realPlaces.filter((p) => p.place_type === 'hotel').length, 4);
    assert.strictEqual(autoFillRes.body.realPlaces.filter((p) => p.place_type === 'restaurant').length, 4);
    assert.ok(autoFillGroqUserPrompt.includes('Hadimba Devi Temple') && autoFillGroqUserPrompt.includes('Zostel Manali') && autoFillGroqUserPrompt.includes('Cafe 1947'));
    const solang = autoFillRes.body.realPlaces.find((p) => p.name === 'Solang Valley');
    assert.strictEqual(solang.image_url, 'https://lh3.googleusercontent.com/solang-real.jpg', 'Missing thumbnailUrl should fetch real photo from Serper /images');
    const jogini = autoFillRes.body.realPlaces.find((p) => p.name === 'Jogini Waterfall');
    assert.ok(jogini.image_url.startsWith('https://images.unsplash.com/'), 'Empty Serper /images result should fallback to Unsplash');
    assert.strictEqual(autoFillRes.body.realPlaces.find((p) => p.name === 'Hadimba Devi Temple').image_url, 'https://example.com/hadimba.jpg');

    // 7. Title Case normalization ("goa" -> "Goa"), upsert failure keeps Serper places, and 0+0 fallback uses Groq recommendedPlaces
    assert.strictEqual(planTripHandler.toTitleCase('  spiti   valley '), 'Spiti Valley');
    const upsertFailRes = createMockRes();
    let seenGoaDistrictUrl = '';
    await planTripHandler(
        {
            method: 'POST',
            body: { startingCity: 'mumbai', destination: 'goa', days: 2, people: 2, budgetPerPerson: 6000 }
        },
        upsertFailRes,
        {
            supabaseUrl: 'https://example.supabase.co',
            supabaseSecretKey: 'test-secret',
            serperApiKey: 'test-serper-key',
            geminiApiKey: '',
            groqApiKey: 'test-groq-key',
            fetchImpl: async (url, options = {}) => {
                if (url.includes('/rest/v1/up_places?district=ilike.')) {
                    seenGoaDistrictUrl = url;
                    return { ok: true, status: 200, json: async () => [] };
                }
                if (url === 'https://google.serper.dev/maps') {
                    const q = JSON.parse(options.body).q;
                    if (q.startsWith('top tourist places in Goa')) {
                        return { ok: true, status: 200, json: async () => ({ places: [{ title: 'Baga Beach', address: 'Calangute, Goa', rating: 4.5 }] }) };
                    }
                    return { ok: true, status: 200, json: async () => ({ places: [] }) };
                }
                if (url.includes('/rest/v1/up_places?on_conflict=district,place_type,name')) {
                    return { ok: false, status: 500, text: async () => 'Simulated DB write failure' };
                }
                if (url.startsWith('https://geocoding-api.open-meteo.com')) {
                    return { ok: true, status: 200, json: async () => ({ results: [] }) };
                }
                if (url === 'https://google.serper.dev/images' || url.startsWith('https://en.wikipedia.org/')) {
                    return { ok: true, status: 200, json: async () => ({ images: [], query: { search: [] } }) };
                }
                if (url === 'https://api.groq.com/openai/v1/chat/completions') {
                    return {
                        ok: true,
                        status: 200,
                        json: async () => ({
                            choices: [{ message: { content: JSON.stringify({ summary: 'Goa!', transport: [], budgetBreakdown: { transport: 2000, stay: 2000, food: 1000, activities: 500, buffer: 500 }, days: [{ day: 1 }, { day: 2 }], recommendedPlaces: [] }) } }]
                        })
                    };
                }
                throw new Error(`Unexpected URL in Goa upsert-failure test: ${url}`);
            }
        }
    );
    assert.ok(seenGoaDistrictUrl.includes('district=ilike.Goa'), 'Destination must be normalized to Title Case "Goa"');
    assert.strictEqual(upsertFailRes.statusCode, 200);
    assert.strictEqual(upsertFailRes.body.realPlaces.length, 1, 'Should still return fetched Serper places even if Supabase upsert fails');
    assert.strictEqual(upsertFailRes.body.realPlaces[0].name, 'Baga Beach');

    // 8. When both Supabase and Serper return 0 places, realPlaces populates from Groq recommendedPlaces
    const aiFallbackRes = createMockRes();
    await planTripHandler(
        {
            method: 'POST',
            body: { startingCity: 'delhi', destination: 'spiti valley', days: 2, people: 2, budgetPerPerson: 7000 }
        },
        aiFallbackRes,
        {
            supabaseUrl: '',
            supabaseSecretKey: '',
            serperApiKey: '',
            geminiApiKey: '',
            groqApiKey: 'test-groq-key',
            fetchImpl: async (url) => {
                if (url.startsWith('https://geocoding-api.open-meteo.com')) {
                    return { ok: true, status: 200, json: async () => ({ results: [] }) };
                }
                if (url === 'https://google.serper.dev/images' || url.startsWith('https://en.wikipedia.org/')) {
                    return { ok: true, status: 200, json: async () => ({ images: [], query: { search: [] } }) };
                }
                if (url === 'https://api.groq.com/openai/v1/chat/completions') {
                    return {
                        ok: true,
                        status: 200,
                        json: async () => ({
                            choices: [
                                {
                                    message: {
                                        content: JSON.stringify({
                                            summary: 'Spiti trip!',
                                            transport: [],
                                            budgetBreakdown: { transport: 2500, stay: 2000, food: 1500, activities: 500, buffer: 500 },
                                            days: [{ day: 1, title: 'Kaza' }, { day: 2, title: 'Key Monastery' }],
                                            recommendedPlaces: [
                                                { name: 'Key Monastery', place_type: 'tourist_place', area: 'Kaza', description: 'Iconic hilltop Buddhist monastery' },
                                                { name: 'Chandratal Lake', place_type: 'tourist_place', area: 'Spiti', description: 'Crescent alpine lake' },
                                                { name: 'Zostel Spiti', place_type: 'hotel', area: 'Kaza', description: 'Backpacker hostel' }
                                            ]
                                        })
                                    }
                                }
                            ]
                        })
                    };
                }
                throw new Error(`Unexpected URL in AI recommendedPlaces fallback test: ${url}`);
            }
        }
    );
    assert.strictEqual(aiFallbackRes.statusCode, 200);
    assert.strictEqual(aiFallbackRes.body.realPlaces.length, 3, 'realPlaces must NEVER be empty when Supabase/Serper return 0');
    assert.strictEqual(aiFallbackRes.body.realPlaces[0].name, 'Key Monastery');
    assert.strictEqual(
        aiFallbackRes.body.realPlaces[0].google_maps_url,
        'https://www.google.com/maps/search/?api=1&query=Key%20Monastery%20Spiti%20Valley'
    );
    assert.ok(aiFallbackRes.body.realPlaces[0].image_url.startsWith('https://images.unsplash.com/'));

    // 9. Verify Gemini 2.5 Flash PRIMARY (responseMimeType: application/json, maxOutputTokens: 4096) + Groq Llama fallback when Gemini fails
    const extracted = planTripHandler.extractJsonFromText('Sure! Here is your trip:\n```json\n{"summary":"Extracted cleanly!"}\n```');
    assert.strictEqual(extracted.summary, 'Extracted cleanly!');

    planTripHandler.resetCachedGroqModel();
    let primaryGeminiGenerationConfig = null;
    let groqWasCalledWhenGeminiSucceeded = false;
    const geminiPrimaryRes = createMockRes();
    await planTripHandler(
        {
            method: 'POST',
            body: { startingCity: 'Delhi', destination: 'Jaipur', days: 2, people: 2, budgetPerPerson: 5000 }
        },
        geminiPrimaryRes,
        {
            supabaseUrl: '',
            supabaseSecretKey: '',
            serperApiKey: '',
            geminiApiKey: 'test-gemini-key',
            groqApiKey: 'test-groq-key',
            fetchImpl: async (url, options = {}) => {
                if (url.startsWith('https://geocoding-api.open-meteo.com')) {
                    return { ok: true, status: 200, json: async () => ({ results: [] }) };
                }
                if (url.startsWith('https://en.wikipedia.org/')) {
                    return { ok: true, status: 200, json: async () => ({ query: { search: [] } }) };
                }
                if (url.startsWith('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=test-gemini-key')) {
                    primaryGeminiGenerationConfig = JSON.parse(options.body).generationConfig;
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
                                                    summary: 'Gemini primary worked seamlessly!',
                                                    transport: [],
                                                    budgetBreakdown: { transport: 1200, stay: 1500, food: 1000, activities: 600, buffer: 200 },
                                                    days: [
                                                        { day: 1, title: 'Amber Fort', places: [{ name: 'Amber Fort', area: 'Amer', description: 'Hilltop palace' }], restaurant: { name: 'LMB', dish: 'Rajasthani Thali', pricePerPerson: 400, area: 'Johari Bazar' } },
                                                        { day: 2, title: 'Hawa Mahal', places: [{ name: 'Hawa Mahal', area: 'Badi Choupad', description: 'Pink wind palace' }], restaurant: { name: 'Tapri Central', dish: 'Chai & Bun Maska', pricePerPerson: 250, area: 'C-Scheme' } }
                                                    ],
                                                    recommendedPlaces: [{ name: 'Hawa Mahal', place_type: 'tourist_place', area: 'Badi Choupad', description: 'Pink palace facade' }]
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
                    groqWasCalledWhenGeminiSucceeded = true;
                    throw new Error('Groq must NOT be called when primary Gemini 2.5 Flash succeeds');
                }
                throw new Error(`Unexpected URL in Gemini primary test: ${url}`);
            }
        }
    );
    assert.strictEqual(geminiPrimaryRes.statusCode, 200);
    assert.strictEqual(groqWasCalledWhenGeminiSucceeded, false, 'Gemini 2.5 Flash must run as PRIMARY without calling Groq');
    assert.strictEqual(primaryGeminiGenerationConfig.responseMimeType, 'application/json');
    assert.strictEqual(primaryGeminiGenerationConfig.maxOutputTokens, 4096);
    assert.strictEqual(geminiPrimaryRes.body.itinerary.summary, 'Gemini primary worked seamlessly!');

    // 9b. When Gemini primary fails (e.g. 503), fall back to Groq Llama with max_tokens: 3000 (skipping qwen)
    planTripHandler.resetCachedGroqModel();
    let fallbackGroqBody = null;
    const groqFallbackRes = createMockRes();
    await planTripHandler(
        {
            method: 'POST',
            body: { startingCity: 'Delhi', destination: 'Rishikesh', days: 2, people: 2, budgetPerPerson: 4500 }
        },
        groqFallbackRes,
        {
            supabaseUrl: '',
            supabaseSecretKey: '',
            serperApiKey: '',
            geminiApiKey: 'test-gemini-key',
            groqApiKey: 'test-groq-key',
            fetchImpl: async (url, options = {}) => {
                if (url.startsWith('https://geocoding-api.open-meteo.com')) {
                    return { ok: true, status: 200, json: async () => ({ results: [] }) };
                }
                if (url.startsWith('https://en.wikipedia.org/')) {
                    return { ok: true, status: 200, json: async () => ({ query: { search: [] } }) };
                }
                if (url.startsWith('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=test-gemini-key')) {
                    return { ok: false, status: 503, text: async () => '{"error":{"message":"Gemini temporarily overloaded"}}' };
                }
                if (url === 'https://api.groq.com/openai/v1/models') {
                    return {
                        ok: true,
                        status: 200,
                        json: async () => ({
                            data: [
                                { id: 'qwen/qwen3-32b', active: true },
                                { id: 'llama-3.3-70b-versatile', active: true }
                            ]
                        })
                    };
                }
                if (url === 'https://api.groq.com/openai/v1/chat/completions') {
                    fallbackGroqBody = JSON.parse(options.body);
                    return {
                        ok: true,
                        status: 200,
                        json: async () => ({
                            choices: [{ message: { content: JSON.stringify({ summary: 'Groq Llama rescued after Gemini 503!', transport: [], budgetBreakdown: { transport: 1000, stay: 1200, food: 1000, activities: 500, buffer: 200 }, days: [{ day: 1, title: 'Laxman Jhula' }, { day: 2, title: 'Ganga Aarti' }] }) } }]
                        })
                    };
                }
                throw new Error(`Unexpected URL in Gemini-to-Groq fallback test: ${url}`);
            }
        }
    );
    assert.strictEqual(groqFallbackRes.statusCode, 200);
    assert.strictEqual(fallbackGroqBody.model, 'llama-3.3-70b-versatile', 'Fallback must skip qwen and choose Llama');
    assert.strictEqual(fallbackGroqBody.max_tokens, 3000, 'Groq fallback must use max_tokens: 3000');
    assert.strictEqual(groqFallbackRes.body.itinerary.summary, 'Groq Llama rescued after Gemini 503!');

    console.log('PASS: api/plan-trip.js uses Gemini 2.5 Flash primary (responseMimeType json, 4096 tokens) + Groq Llama fallback (3000 tokens, skip qwen)');
}

async function runUiTests() {
    const homeHtml = fs.readFileSync(path.join(ROOT_DIR, 'public', 'home.html'), 'utf8');
    assert.ok(homeHtml.includes('href="ai-planner.html"'), 'home.html must link to ai-planner.html');
    assert.ok(homeHtml.includes('Plan with AI ✨'), 'home.html must display prominent "Plan with AI ✨" button');

    const plannerHtml = fs.readFileSync(path.join(ROOT_DIR, 'public', 'ai-planner.html'), 'utf8');
    assert.ok(!plannerHtml.includes('No pre-cached Supabase places'), 'ai-planner.html must not show "No pre-cached Supabase places"');
    const cityEntries = [...plannerHtml.matchAll(/\{\s*name:\s*'([^']+)',\s*state:\s*'([^']+)'\s*\}/g)];
    assert.ok(cityEntries.length >= 60, `Expected at least 60 curated Indian cities, found ${cityEntries.length}`);

    let fetchedBody = null;
    const geocodingQueries = [];
    const dom = new JSDOM(plannerHtml, {
        url: 'http://localhost:3005/ai-planner.html',
        runScripts: 'dangerously',
        beforeParse(win) {
            win.fetch = async (url, options) => {
                if (String(url).startsWith('https://geocoding-api.open-meteo.com/v1/search')) {
                    geocodingQueries.push(String(url));
                    return {
                        ok: true,
                        status: 200,
                        json: async () => ({
                            results: [
                                { name: 'Gokarna', admin1: 'Karnataka', country_code: 'IN' },
                                { name: 'Goiânia', admin1: 'Goiás', country_code: 'BR' },
                                { name: 'Gorakhpur', admin1: 'Uttar Pradesh', country_code: 'IN' }
                            ]
                        })
                    };
                }
                assert.strictEqual(url, '/api/plan-trip');
                assert.strictEqual(options.method, 'POST');
                fetchedBody = JSON.parse(options.body);
                await new Promise((r) => setTimeout(r, 25));
                return {
                    ok: true,
                    status: 200,
                    json: async () => ({
                        weather: {
                            available: true,
                            location: 'Manali, Himachal Pradesh, India',
                            daily: [
                                { date: '2026-12-01', tempMax: 12, tempMin: 1, precipitationProbabilityMax: 15 },
                                { date: '2026-12-02', tempMax: 11, tempMin: 0, precipitationProbabilityMax: 20 }
                            ]
                        },
                        itinerary: {
                            summary: 'Crisp mountain budget trip from Delhi to Manali. Carry heavy woolens.',
                            transport: [
                                { mode: 'HRTC Ordinary / Semi-Deluxe Bus', route: 'Delhi ISBT → Manali Bus Stand', estimatedCostPerPerson: 900, notes: 'Overnight sleeper' }
                            ],
                            budgetBreakdown: {
                                transport: 1800,
                                stay: 1400,
                                food: 1200,
                                activities: 400,
                                buffer: 200,
                                totalPerPerson: 5000,
                                totalGroup: 20000
                            },
                            days: [
                                {
                                    day: 1,
                                    title: 'Old Manali & Hadimba Walk',
                                    morning: 'Arrive in Manali & check into hostel',
                                    afternoon: 'Hadimba Devi Temple cedar walk',
                                    evening: 'Mall Road momos & local stroll',
                                    places: [
                                        {
                                            name: 'Hadimba Devi Temple',
                                            area: 'Dhungri',
                                            description: 'Ancient pagoda-style wooden temple surrounded by cedar forest',
                                            image_url: 'https://upload.wikimedia.org/wikipedia/commons/hadimba.jpg',
                                            google_maps_url: 'https://www.google.com/maps/search/?api=1&query=Hadimba%20Devi%20Temple%20Manali'
                                        },
                                        {
                                            name: 'Mall Road Manali',
                                            area: 'Center',
                                            description: 'Lively pedestrian street for local momos and handicrafts',
                                            image_url: 'https://upload.wikimedia.org/wikipedia/commons/mall-road.jpg',
                                            google_maps_url: 'https://www.google.com/maps/search/?api=1&query=Mall%20Road%20Manali'
                                        }
                                    ],
                                    restaurant: {
                                        name: 'Cafe 1947',
                                        dish: 'Wood-fired trout & Italian pizza',
                                        pricePerPerson: 350,
                                        area: 'Old Manali',
                                        google_maps_url: 'https://www.google.com/maps/search/?api=1&query=Cafe%201947%20Old%20Manali%20Manali'
                                    },
                                    foodSpot: 'Chopsticks Mall Road (₹250)',
                                    stayTip: 'Old Manali Hostel Bed (₹450)'
                                },
                                {
                                    day: 2,
                                    title: 'Solang Valley & Vashisht Springs',
                                    morning: 'Shared taxi to Solang Valley',
                                    afternoon: 'Snow viewpoints & Jogini Falls trek',
                                    evening: 'Hot water bath at Vashisht',
                                    places: [
                                        {
                                            name: 'Solang Valley',
                                            area: 'Burwa',
                                            description: 'Adventure snow valley offering cable cars and views',
                                            image_url: 'https://upload.wikimedia.org/wikipedia/commons/solang.jpg',
                                            google_maps_url: 'https://www.google.com/maps/search/?api=1&query=Solang%20Valley%20Manali'
                                        }
                                    ],
                                    restaurant: {
                                        name: 'Vashisht Rooftop Cafe',
                                        dish: 'Himachali Siddu platter',
                                        pricePerPerson: 220,
                                        area: 'Vashisht',
                                        google_maps_url: 'https://www.google.com/maps/search/?api=1&query=Vashisht%20Rooftop%20Cafe%20Manali'
                                    },
                                    foodSpot: 'Vashisht Rooftop Cafe (₹300)',
                                    stayTip: 'Old Manali Hostel Bed (₹450)'
                                }
                            ]
                        },
                        realPlaces: [
                            {
                                district: 'Manali',
                                place_type: 'tourist_place',
                                name: 'Hadimba Devi Temple',
                                area: 'Dhungri',
                                address: 'Hadimba Temple Rd, Manali 175131',
                                latitude: 32.2484,
                                longitude: 77.1809,
                                rating: 4.8,
                                rating_count: 58000
                            },
                            {
                                district: 'Manali',
                                place_type: 'hotel',
                                name: 'Zostel Manali',
                                area: 'Old Manali',
                                address: 'Old Manali 175131',
                                rating: 4.6
                            },
                            {
                                district: 'Manali',
                                place_type: 'restaurant',
                                name: 'Cafe 1947',
                                area: 'Old Manali',
                                address: 'Old Manali 175131',
                                rating: 4.5
                            }
                        ]
                    })
                };
            };
        }
    });

    try {
        await new Promise((r) => setTimeout(r, 30));
        const doc = dom.window.document;

        // Test autocomplete on Destination (debounced Open-Meteo + local Indian cities + IN filter + keyboard)
        const destInput = doc.getElementById('destination');
        const destList = doc.getElementById('destination-suggestions');
        destInput.value = 'go';
        destInput.dispatchEvent(new dom.window.Event('input', { bubbles: true }));

        assert.ok(destList.classList.contains('visible'), 'Local Indian suggestions should appear immediately while typing');
        assert.ok(destList.textContent.includes('Goa') && destList.textContent.includes('— Goa'));

        await new Promise((r) => setTimeout(r, 290));
        assert.strictEqual(geocodingQueries.length, 1, 'After 250ms debounce, 2+ chars should query Open-Meteo geocoding');
        assert.ok(destList.textContent.includes('Gorakhpur') && destList.textContent.includes('Uttar Pradesh'));
        assert.ok(!destList.textContent.includes('Goiânia'), 'Non-India (BR) Open-Meteo results must be filtered out');

        destInput.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
        destInput.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        assert.strictEqual(destInput.value, 'Goa');
        assert.ok(!destList.classList.contains('visible'), 'Selecting suggestion via Enter should close dropdown');

        // Also verify Escape + outside click closing on Starting City autocomplete
        const startInput = doc.getElementById('starting-city');
        const startList = doc.getElementById('starting-city-suggestions');
        startInput.value = 'va';
        startInput.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
        assert.ok(startList.classList.contains('visible') && startList.textContent.includes('Varanasi'));
        startInput.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        assert.ok(!startList.classList.contains('visible'), 'Escape key must close autocomplete dropdown');

        startInput.value = 'Del';
        startInput.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
        assert.ok(startList.classList.contains('visible'));
        doc.body.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
        assert.ok(!startList.classList.contains('visible'), 'Clicking outside must close autocomplete dropdown');

        // Submit full form
        doc.getElementById('starting-city').value = 'Delhi';
        doc.getElementById('destination').value = 'Manali';
        doc.getElementById('days').value = '2';
        doc.getElementById('people').value = '4';
        doc.getElementById('budget-per-person').value = '5000';
        doc.querySelector('[data-group-type="Friends"]').click();
        doc.querySelector('[data-vibe="Adventure"]').click();

        doc.getElementById('ai-planner-form').dispatchEvent(
            new dom.window.Event('submit', { bubbles: true, cancelable: true })
        );

        await new Promise((r) => setTimeout(r, 8));
        assert.ok(doc.getElementById('ai-status-box').classList.contains('visible'), 'Loading status box should become visible');
        assert.ok(
            doc.getElementById('ai-status-title').textContent.includes('Crafting your personalized budget trip...'),
            'Loading text must read "Crafting your personalized budget trip..."'
        );

        await new Promise((r) => setTimeout(r, 60));
        assert.deepStrictEqual(fetchedBody, {
            startingCity: 'Delhi',
            destination: 'Manali',
            days: 2,
            people: 4,
            budgetPerPerson: 5000,
            groupType: 'Friends',
            vibe: 'Adventure'
        });
        assert.ok(doc.getElementById('ai-results-section').classList.contains('visible'));
        assert.ok(doc.getElementById('weather-banner-card').textContent.includes('Manali, Himachal Pradesh, India'));
        assert.ok(doc.getElementById('budget-breakdown-card').textContent.includes('₹20,000'));
        assert.ok(doc.getElementById('transport-guide-card').textContent.includes('HRTC Ordinary'));
        const dayCards = doc.querySelectorAll('.day-card');
        assert.strictEqual(dayCards.length, 2);
        assert.strictEqual(doc.getElementById('real-places-container'), null, 'Duplicate bottom Top Tourist Spots section must be removed');

        const day1Places = dayCards[0].querySelectorAll('.day-place-card');
        assert.strictEqual(day1Places.length, 2, 'Day 1 must render its place cards directly inside Day 1 card');
        assert.ok(day1Places[0].textContent.includes('Hadimba Devi Temple') && day1Places[0].textContent.includes('Dhungri'));
        const day1Img = day1Places[0].querySelector('img');
        assert.strictEqual(day1Img.getAttribute('referrerpolicy'), 'no-referrer');
        assert.strictEqual(day1Img.getAttribute('loading'), 'lazy');

        const day1MapBtn = day1Places[0].querySelector('.card-btn-map');
        assert.strictEqual(day1MapBtn.textContent, '📍 Open in Google Maps');
        assert.strictEqual(day1MapBtn.getAttribute('href'), 'https://www.google.com/maps/search/?api=1&query=Hadimba%20Devi%20Temple%20Manali');

        const day1Restaurant = dayCards[0].querySelector('.day-restaurant-card');
        assert.ok(day1Restaurant, 'Day 1 must render clickable restaurant card directly inside Day 1 card');
        assert.ok(day1Restaurant.textContent.includes('Cafe 1947') && day1Restaurant.textContent.includes('Wood-fired trout'));
        assert.strictEqual(day1Restaurant.getAttribute('href'), 'https://www.google.com/maps/search/?api=1&query=Cafe%201947%20Old%20Manali%20Manali');

        const staysFoodBtn = doc.getElementById('stays-food-cta-link');
        assert.strictEqual(staysFoodBtn.textContent.trim(), 'View Real Hotels & Restaurants in Manali →');
        assert.strictEqual(staysFoodBtn.getAttribute('href'), 'stays-food.html?city=Manali');

        console.log('PASS: ai-planner.html renders day-specific places, clickable restaurant cards, no duplicate bottom list & stays-food.html CTA');
    } finally {
        dom.window.close();
    }
}

async function runStaysFoodTests() {
    const sfHtml = fs.readFileSync(path.join(ROOT_DIR, 'public', 'stays-food.html'), 'utf8');
    const getDistrictUrls = [];
    const dom = new JSDOM(sfHtml, {
        url: 'http://localhost:3005/stays-food.html?city=manali',
        runScripts: 'dangerously',
        beforeParse(win) {
            win.fetch = async (url) => {
                getDistrictUrls.push(url);
                return {
                    ok: true,
                    status: 200,
                    json: async () => ({
                        source: 'cache',
                        places: [
                            {
                                district: 'Manali',
                                place_type: 'tourist_place',
                                name: 'Hadimba Devi Temple'
                            },
                            {
                                district: 'Manali',
                                place_type: 'hotel',
                                name: 'Snow Valley Resorts',
                                area: 'Log Huts Area',
                                address: 'Log Huts Area, Manali 175131',
                                basic_info: '4-star mountain resort',
                                image_url: 'https://lh3.googleusercontent.com/snow-valley.jpg',
                                latitude: 32.249,
                                longitude: 77.182,
                                rating: 4.5,
                                rating_count: 3200
                            },
                            {
                                district: 'Manali',
                                place_type: 'restaurant',
                                name: 'Cafe 1947',
                                area: 'Old Manali',
                                address: 'Near Nehru Kund Bridge, Old Manali',
                                basic_info: 'Riverside Italian & Indian cafe',
                                image_url: 'https://lh3.googleusercontent.com/cafe1947.jpg',
                                latitude: 32.254,
                                longitude: 77.183,
                                rating: 4.6,
                                rating_count: 6800
                            }
                        ]
                    })
                };
            };
        }
    });

    try {
        await new Promise((r) => setTimeout(r, 60));
        const doc = dom.window.document;
        assert.strictEqual(getDistrictUrls[0], '/api/get-district?name=Manali');
        assert.strictEqual(doc.getElementById('sf-hero-title').textContent, 'Hotels & Restaurants in Manali');

        // Default Hotels & Stays tab
        let cards = doc.querySelectorAll('#sf-cards-grid .place-card');
        assert.strictEqual(cards.length, 1);
        assert.ok(cards[0].textContent.includes('Snow Valley Resorts'));
        assert.ok(cards[0].textContent.includes('Log Huts Area'));
        const hotelImg = cards[0].querySelector('img');
        assert.strictEqual(hotelImg.getAttribute('referrerpolicy'), 'no-referrer');
        assert.strictEqual(hotelImg.getAttribute('loading'), 'lazy');
        assert.strictEqual(
            cards[0].querySelector('.card-btn-map').getAttribute('href'),
            'https://www.google.com/maps?q=32.249,77.182'
        );

        // Switch to Restaurants & Cafes tab
        doc.querySelector('[data-tab="restaurant"]').click();
        await new Promise((r) => setTimeout(r, 20));
        cards = doc.querySelectorAll('#sf-cards-grid .place-card');
        assert.strictEqual(cards.length, 1);
        assert.ok(cards[0].textContent.includes('Cafe 1947'));
        const restImg = cards[0].querySelector('img');
        assert.strictEqual(restImg.getAttribute('referrerpolicy'), 'no-referrer');
        assert.strictEqual(restImg.getAttribute('loading'), 'lazy');

        console.log('PASS: stays-food.html renders Hotels & Stays + Restaurants & Cafes tabs with no-referrer lazy photos and Google Maps links');
    } finally {
        dom.window.close();
    }
}

(async function main() {
    await runFetchRealImageTests();
    await runApiPlanTripTests();
    await runUiTests();
    await runStaysFoodTests();
})().catch((err) => {
    console.error('AI PLANNER TEST FAILED:', err);
    process.exit(1);
});
