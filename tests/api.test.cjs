const assert = require('assert');
const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT_DIR, 'server', 'data');

async function run() {
    const snapshots = {};
    for (const file of ['users.json', 'trips.json', 'inquiries.json']) {
        const fp = path.join(DATA_DIR, file);
        snapshots[fp] = fs.existsSync(fp) ? fs.readFileSync(fp, 'utf8') : null;
    }

    const { createApp } = require(path.join(ROOT_DIR, 'server', 'index.js'));
    const app = createApp();
    const server = await new Promise((resolve) => {
        const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });

    const port = server.address().port;
    const base = `http://127.0.0.1:${port}`;
    console.log(`Express API test server running on ${base}`);

    async function call(method, urlPath, body = null, token = null) {
        const headers = { Accept: 'application/json' };
        if (body !== null) headers['Content-Type'] = 'application/json';
        if (token) headers.Authorization = `Bearer ${token}`;
        const res = await fetch(`${base}${urlPath}`, {
            method,
            headers,
            body: body !== null ? JSON.stringify(body) : undefined
        });
        const json = await res.json();
        return { status: res.status, json };
    }

    try {
        const health = await call('GET', '/api/health');
        assert.strictEqual(health.status, 200);
        assert.strictEqual(health.json.status, 'ok');
        assert.strictEqual(health.json.catalog.districts, 7);
        assert.strictEqual(health.json.catalog.places, 98);
        assert.strictEqual(health.json.catalog.photos, 980);
        console.log('PASS: GET /api/health');

        const districts = await call('GET', '/api/places/districts');
        assert.strictEqual(districts.status, 200);
        assert.strictEqual(districts.json.districts.length, 7);

        const search = await call('GET', '/api/places?city=mirzapur&q=chunar');
        assert.strictEqual(search.status, 200);
        assert.ok(search.json.count >= 1);

        const single = await call('GET', '/api/places/mirzapur/card-vindhyavasini');
        assert.strictEqual(single.status, 200);
        assert.strictEqual(single.json.place.name, 'Vindhyavasini Temple');

        const missingPlace = await call('GET', '/api/places/mirzapur/nonexistent');
        assert.strictEqual(missingPlace.status, 404);
        console.log('PASS: Places catalog routes');

        const badReg = await call('POST', '/api/auth/register', { email: 'invalid', password: '123' });
        assert.strictEqual(badReg.status, 400);

        const email = `verifier_${Date.now()}@example.com`;
        const reg = await call('POST', '/api/auth/register', { name: 'Ravi Test', email, password: 'secret123' });
        assert.strictEqual(reg.status, 201);
        assert.ok(reg.json.token);
        assert.strictEqual(reg.json.user.passwordHash, undefined);

        const dup = await call('POST', '/api/auth/register', { name: 'Dup', email, password: 'secret123' });
        assert.strictEqual(dup.status, 409);

        const badLogin = await call('POST', '/api/auth/login', { email, password: 'wrong' });
        assert.strictEqual(badLogin.status, 401);

        const login = await call('POST', '/api/auth/login', { email, password: 'secret123' });
        assert.strictEqual(login.status, 200);
        const token = login.json.token;

        const me = await call('GET', '/api/auth/me', null, token);
        assert.strictEqual(me.status, 200);
        assert.strictEqual(me.json.user.email, email);
        console.log('PASS: Auth register / login / me');

        const t1 = await call('POST', '/api/trips', {
            id: 'trip_alpha',
            formData: { pickupLocation: 'Varanasi', days: 3, budget: 'moderate', landscapes: ['spiritual'] }
        }, token);
        assert.strictEqual(t1.status, 201);

        const t2 = await call('POST', '/api/trips', {
            id: 'trip_beta',
            formData: { pickupLocation: 'Mirzapur', days: 2, budget: 'budget', landscapes: ['waterfalls'] }
        }, token);
        assert.strictEqual(t2.status, 201);

        const act = await call('PATCH', '/api/trips/trip_alpha/activate', {}, token);
        assert.strictEqual(act.status, 200);
        assert.strictEqual(act.json.activeTrip.id, 'trip_alpha');

        const del = await call('DELETE', '/api/trips/trip_alpha', null, token);
        assert.strictEqual(del.status, 200);
        assert.strictEqual(del.json.activeTrip.id, 'trip_beta');
        console.log('PASS: Trips CRUD + activation');

        const contact = await call('POST', '/api/contact', {
            firstName: 'Ravi',
            lastName: 'Tester',
            email: 'ravi@example.com',
            subject: 'Express Test Inquiry',
            message: 'Checking persistent contact route'
        });
        assert.strictEqual(contact.status, 201);
        console.log('PASS: Contact inquiry route');

        const notFound = await call('GET', '/api/unknown/route');
        assert.strictEqual(notFound.status, 404);
        console.log('PASS: 404 JSON API fallback');
    } finally {
        await new Promise((resolve) => server.close(resolve));
        for (const [fp, content] of Object.entries(snapshots)) {
            if (content === null) {
                if (fs.existsSync(fp)) fs.unlinkSync(fp);
            } else {
                fs.writeFileSync(fp, content, 'utf8');
            }
        }
    }
}

run().catch((err) => {
    console.error('API TEST FAILED:', err);
    process.exit(1);
});
