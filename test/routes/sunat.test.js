const { test } = require('node:test');
const assert = require('node:assert/strict');
const nock = require('nock');
const request = require('supertest');
const fs = require('node:fs');
const { join } = require('node:path');
const { createApp } = require('../helpers/setup');

const app = createApp();

const SUNAT = 'https://e-consultaruc.sunat.gob.pe';
const RESULT_HTML = fs.readFileSync(join(__dirname, '..', 'fixtures', 'sunat-result.html'));
const CHALLENGE_HTML = fs.readFileSync(join(__dirname, '..', 'fixtures', 'sunat-challenge.html'));

function nockRuc(status, body) {
    return nock(SUNAT).post('/cl-ti-itmrconsruc/jcrS00Alias').reply(status, body);
}

test('sunat: malformed ruc -> 400', async () => {
    const res = await request(app).get('/v2/sunat/ruc/123');
    assert.equal(res.status, 400);
    assert.equal(res.body.status, 400);
});

test('sunat: fixture parses to expected object', async () => {
    nockRuc(200, RESULT_HTML);
    const res = await request(app).get('/v2/sunat/ruc/20100070970');
    assert.equal(res.status, 200);
    assert.equal(res.body.rucNumber, '20100070970');
    assert.equal(res.body.businessName, 'SUPERMERCADOS PERUANOS S.A.');
    assert.equal(res.body.taxpayerType, 'SOCIEDAD ANONIMA');
    assert.equal(res.body.taxpayerStatus, 'ACTIVO');
    assert.equal(res.body.taxpayerCondition, 'HABIDO');
    assert.ok(Array.isArray(res.body.economicActivities));
    assert.equal(res.body.economicActivities[0].type, 'primary');
    assert.ok(Array.isArray(res.body.electronicVouchers));
    assert.equal(res.body.electronicVouchers[0].type, 'FACTURA');
    assert.equal(res.body.electronicVouchers[0].since, '01/08/2001');
});

test('sunat: challenge/not-found page -> 404', async () => {
    nockRuc(403, CHALLENGE_HTML);
    const res = await request(app).get('/v2/sunat/ruc/99999999999');
    assert.equal(res.status, 404);
    assert.equal(res.body.message, 'RUC no encontrado.');
});

test('sunat: upstream network error -> 500', async () => {
    nock(SUNAT).post('/cl-ti-itmrconsruc/jcrS00Alias').replyWithError('connection reset');
    const res = await request(app).get('/v2/sunat/ruc/88888888888');
    assert.equal(res.status, 500);
    assert.equal(res.body.status, 500);
});
