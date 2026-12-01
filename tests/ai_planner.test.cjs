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
        if (url === 'https://api.groq.com/openai/v1/chat/completions') {
            groqRequestBody = JSON.parse(options.body);
            assert.strictEqual(groqRequestBody.model, 'llama-3.3-70b-versatile');
            assert.deepStrictEqual(groqRequestBody.response_format, { type: 'json_object' });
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
                                            foodSpot: 'Kashi Chat Bhandar (₹180)',
                                            stayTip: 'Zostel Varanasi dormitory near Assi Ghat (~₹650/night)'
                                        },
                                        {
                                            day: 2,
                                            title: 'Sarnath Heritage & Riverfront',
                                            morning: 'Shared auto to Sarnath Dhamek Stupa & museum',
                                            afternoon: 'Monastery gardens & Sankat Mochan visit',
                                            evening: 'Manikarnika & Banarasi bazaar walk',
                                            foodSpot: 'Blue Lassi & local thali (₹220)',
                                            stayTip: 'Stay another night near Assi Ghat'
                                        },
                                        {
                                            day: 3,
                                            title: 'Sunrise Walk & Departure',
                                            morning: 'Ramnagar Fort & final chai by Ganga',
                                            afternoon: 'Pack & catch afternoon train to Delhi',
                                            evening: 'Overnight journey home',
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
        throw new Error(`Unexpected URL in plan-trip test: ${url}`);
    };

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
    assert.ok(groqRequestBody.messages[1].content.includes('Kashi Vishwanath Temple'));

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

    console.log('PASS: api/plan-trip.js integrates Supabase realPlaces, Open-Meteo weather, Groq JSON & Express route');
}

async function runUiTests() {
    const homeHtml = fs.readFileSync(path.join(ROOT_DIR, 'public', 'home.html'), 'utf8');
    assert.ok(homeHtml.includes('href="ai-planner.html"'), 'home.html must link to ai-planner.html');
    assert.ok(homeHtml.includes('Plan with AI ✨'), 'home.html must display prominent "Plan with AI ✨" button');

    const plannerHtml = fs.readFileSync(path.join(ROOT_DIR, 'public', 'ai-planner.html'), 'utf8');

    let fetchedBody = null;
    const dom = new JSDOM(plannerHtml, {
        url: 'http://localhost:3005/ai-planner.html',
        runScripts: 'dangerously',
        beforeParse(win) {
            win.fetch = async (url, options) => {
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
                                    foodSpot: 'Chopsticks Mall Road (₹250)',
                                    stayTip: 'Old Manali Hostel Bed (₹450)'
                                },
                                {
                                    day: 2,
                                    title: 'Solang Valley & Vashisht Springs',
                                    morning: 'Shared taxi to Solang Valley',
                                    afternoon: 'Snow viewpoints & Jogini Falls trek',
                                    evening: 'Hot water bath at Vashisht',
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
        assert.strictEqual(doc.querySelectorAll('.day-card').length, 2);
        const mapHref = doc.querySelector('#real-places-grid .card-btn-map').getAttribute('href');
        assert.strictEqual(mapHref, 'https://www.google.com/maps?q=32.2484,77.1809');

        console.log('PASS: ai-planner.html form, loading state, all result cards & home.html Plan with AI ✨ CTA verified');
    } finally {
        dom.window.close();
    }
}

(async function main() {
    await runApiPlanTripTests();
    await runUiTests();
})().catch((err) => {
    console.error('AI PLANNER TEST FAILED:', err);
    process.exit(1);
});
