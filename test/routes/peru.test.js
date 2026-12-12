const { test, mock } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { createApp } = require('../helpers/setup');

// Stub the DB/scraper modules BEFORE createApp() — routes destructure them at require time
const igpDb = require('../../src/utils/igp-db');
const igpScraper = require('../../src/utils/igp-scraper');
const indeciDb = require('../../src/utils/indeci-db');
const bomberosDb = require('../../src/utils/bomberos-db');
const ineiDb = require('../../src/utils/inei-crime-db');

mock.method(igpDb, 'getSignificantEarthquakes', async () => [{ code: 'sig1', magnitude: 5.1 }]);
mock.method(igpDb, 'getEarthquakeByCode', async (code) =>
    code === '2026-0001' ? { code: '2026-0001', magnitude: 4.2 } : null);
mock.method(igpDb, 'getEarthquakesByHoursRange', async () => []);
mock.method(igpDb, 'getEarthquakesByDaysRange', async () => []);
mock.method(igpDb, 'getLastEarthquake', async () => ({ code: 'latest1' }));
mock.method(igpDb, 'getEarthquakeLastUpdateStatus', async () => ({}));
mock.method(igpDb, 'batchUpsertEarthquakes', async () => ({ upserted: 2 }));
mock.method(igpScraper, 'fetchRecentEarthquakes', async () => [{ code: 'a' }, { code: 'b' }]);

let indeciHoursImpl = async () => [{ id: 1 }];
mock.method(indeciDb, 'getIndeciByHoursRange', async (...args) => indeciHoursImpl(...args));
mock.method(indeciDb, 'getIndeciByDaysRange', async () => [{ id: 1 }]);
mock.method(indeciDb, 'getIndeciLastUpdateStatus', async () => ({}));
mock.method(indeciDb, 'countIndeciDuplicates', async () => 3);
mock.method(indeciDb, 'deduplicateIndeciRecords', async () => 3);

mock.method(bomberosDb, 'getIncidentesByHoursRange', async () => [{ id: 1 }]);
mock.method(bomberosDb, 'getIncidentesByDaysRange', async () => [{ id: 1 }]);
mock.method(bomberosDb, 'getIncidentesByDistrito', async () => []);
mock.method(bomberosDb, 'getLastUpdateStatus', async () => ({}));
mock.method(bomberosDb, 'getIncidentesMissingGeo', async () => []);

mock.method(ineiDb, 'getCrimePoints', async () => [{ id: 1, tipo: 'robo' }]);
mock.method(ineiDb, 'getCrimeStats', async () => ({ total: 1 }));
mock.method(ineiDb, 'getCrimeTypes', async () => ['robo']);
mock.method(ineiDb, 'countCrimePoints', async () => 1);
mock.method(ineiDb, 'initializeDatabase', async () => {});
mock.method(ineiDb, 'upsertCrimePoints', async () => 0);

const app = createApp();

test('igp: /earthquakes/significant is reachable (not shadowed by :code)', async () => {
    const res = await request(app).get('/v2/peru/igp/earthquakes/significant');
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.count, 1);
    assert.equal(res.body.magnitudeThreshold, 4.0);
    assert.equal(res.body.data[0].code, 'sig1');
});

test('igp: /earthquakes/:code still works', async () => {
    const res = await request(app).get('/v2/peru/igp/earthquakes/2026-0001');
    assert.equal(res.status, 200);
    assert.equal(res.body.data.code, '2026-0001');
});

test('igp: unknown code -> 404', async () => {
    const res = await request(app).get('/v2/peru/igp/earthquakes/nope-123');
    assert.equal(res.status, 404);
    assert.equal(res.body.success, false);
});

test('igp admin: /earthquakes/update without key -> 401', async () => {
    const res = await request(app).post('/v2/peru/igp/earthquakes/update');
    assert.equal(res.status, 401);
});

test('igp admin: /earthquakes/update wrong key -> 401', async () => {
    const res = await request(app).post('/v2/peru/igp/earthquakes/update').set('x-api-key', 'wrong');
    assert.equal(res.status, 401);
});

test('igp admin: /earthquakes/update with key -> 200', async () => {
    const res = await request(app).post('/v2/peru/igp/earthquakes/update').set('x-api-key', 'test-internal-key');
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
});

test('indeci: list endpoint works', async () => {
    const res = await request(app).get('/v2/peru/indeci/incidentes');
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.ok(res.body.data.length >= 0);
});

test('indeci admin: /deduplicate without key -> 401, with key -> 200', async () => {
    const r1 = await request(app).post('/v2/peru/indeci/incidentes/deduplicate');
    assert.equal(r1.status, 401);
    const r2 = await request(app).post('/v2/peru/indeci/incidentes/deduplicate').set('x-api-key', 'test-internal-key');
    assert.equal(r2.status, 200);
    assert.equal(r2.body.success, true);
    assert.equal(r2.body.duplicatesRemoved, 3);
});

test('bomberos: list endpoint works', async () => {
    const res = await request(app).get('/v2/peru/bomberos/incidentes');
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
});

test('inei: list endpoint works', async () => {
    const res = await request(app).get('/v2/peru/inei/criminals');
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
});

test('peru: 500 path returns generic message without leaking error.message', async () => {
    // make the DB throw with a hostname-looking message via the delegated impl
    indeciHoursImpl = async () => {
        throw new Error('connect ECONNREFUSED db.internal.host:3306');
    };
    const res = await request(app).get('/v2/peru/indeci/incidentes?horas=6');
    assert.equal(res.status, 500);
    assert.equal(res.body.success, false);
    assert.equal(res.body.error, 'Error interno del servidor');
    assert.ok(!JSON.stringify(res.body).includes('db.internal.host'));
    assert.ok(res.body.timestamp);
});
