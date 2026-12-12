require('./helpers/setup');

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const nock = require('nock');
const { createApp } = require('./helpers/setup');

const app = createApp();

describe('app foundation', () => {
    it('GET / returns the welcome payload', async () => {
        const res = await request(app).get('/');
        assert.equal(res.status, 200);
        assert.equal(res.body.message, 'Welcome to the MDCDEV API');
    });

    it('GET /health returns ok without rate limit', async () => {
        const res = await request(app).get('/health');
        assert.equal(res.status, 200);
        assert.equal(res.body.status, 'ok');
        assert.ok(res.body.timestamp);
        assert.ok(res.body.version);
        assert.ok(typeof res.body.uptime === 'number');
    });

    it('unknown path returns 404 with code 10005', async () => {
        const res = await request(app).get('/v9/does-not-exist');
        assert.equal(res.status, 404);
        assert.deepEqual(res.body, {
            message: 'This resource does not exist',
            code: 10005,
        });
    });

    it('OPTIONS preflight is answered by the cors middleware', async () => {
        const res = await request(app)
            .options('/v2/peruserver/trucky/webhook')
            .set('Origin', 'https://example.com')
            .set('Access-Control-Request-Method', 'POST')
            .set('Access-Control-Request-Headers', 'content-type,x-api-key');
        assert.equal(res.status, 204);
        assert.equal(res.headers['access-control-allow-origin'], '*');
        assert.match(res.headers['access-control-allow-methods'], /POST/);
        const allowHeaders = res.headers['access-control-allow-headers'].toLowerCase();
        assert.ok(allowHeaders.includes('content-type'));
        assert.ok(allowHeaders.includes('x-api-key'));
        assert.equal(res.headers['access-control-allow-credentials'], undefined);
    });

    it('helmet and branding headers are present', async () => {
        const res = await request(app).get('/');
        assert.equal(res.headers['x-content-type-options'], 'nosniff');
        assert.equal(res.headers['cross-origin-resource-policy'], 'cross-origin');
        assert.equal(res.headers['x-powered-by'], 'Any Dev Code');
        assert.equal(res.headers['x-developer'], 'MDCDEV');
    });

    it('invalid JSON body returns a 400 JSON error', async () => {
        const res = await request(app)
            .post('/v2/peruserver/trucky/webhook')
            .set('Content-Type', 'application/json')
            .send('{ not valid json');
        assert.equal(res.status, 400);
        assert.equal(res.body.code, 400);
        assert.equal(res.body.message, 'Bad request');
    });

    it('body larger than 2mb returns a 413 JSON error', async () => {
        const bigBody = JSON.stringify({ data: 'x'.repeat(3 * 1024 * 1024) });
        const res = await request(app)
            .post('/v2/peruserver/trucky/webhook')
            .set('Content-Type', 'application/json')
            .send(bigBody);
        assert.equal(res.status, 413);
        assert.equal(res.body.code, 413);
        assert.equal(res.body.message, 'Payload too large');
    });
});

describe('express 5 route compatibility', () => {
    it('/v2/peru/cameras/:id.m3u8 still matches', async () => {
        const res = await request(app).get('/v2/peru/cameras/not-a-camera.m3u8');
        assert.equal(res.status, 404);
        assert.equal(res.body.success, false);
        assert.equal(res.body.error, 'Camara no encontrada');
    });

    it('/v2/github/users/:username/avatar{:ext} still matches', async () => {
        nock('https://api.github.com')
            .get('/users/octocat')
            .reply(200, { avatar_url: 'https://avatars.githubusercontent.com/u/583231?v=4' });
        const res = await request(app).get('/v2/github/users/octocat/avatar.png');
        assert.equal(res.status, 302);
        assert.equal(res.headers.location, 'https://avatars.githubusercontent.com/u/583231?v=4');
    });

    it('github RegExp route for orgs still matches req.params[0]', async () => {
        nock('https://api.github.com')
            .get('/users/octocat/orgs')
            .reply(200, []);
        const res = await request(app).get('/v2/github/users/octocat/orgs');
        assert.equal(res.status, 200);
        assert.deepEqual(res.body, { organizations: [] });
    });

    it('discord RegExp avatar route still matches req.params[0]/[1]', async () => {
        nock('https://discord.com')
            .get('/api/v10/users/1234')
            .reply(200, { id: '1234', avatar: 'abc123', discriminator: '0' });
        const res = await request(app).get('/v2/discord/users/1234/avatar.png');
        assert.equal(res.status, 302);
        assert.match(res.headers.location, /^https:\/\/cdn\.discordapp\.com\//);
    });
});
