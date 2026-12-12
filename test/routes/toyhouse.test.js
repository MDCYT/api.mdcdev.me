const { test } = require('node:test');
const assert = require('node:assert/strict');
const nock = require('nock');
const request = require('supertest');
const fs = require('node:fs');
const { join } = require('node:path');
const { createApp } = require('../helpers/setup');

// setup.js strips secret env vars at load — set them after, before createApp()
process.env.TOYHOUSE_COOKIES = 'remember_web_x=abc';

const app = createApp();

const TOYHOUSE = 'https://toyhou.se';
const USER_HTML = fs.readFileSync(join(__dirname, '..', 'fixtures', 'toyhouse-user.html'));
const CHALLENGE_HTML = fs.readFileSync(join(__dirname, '..', 'fixtures', 'sunat-challenge.html'));

function nockUser(username, status, body) {
    return nock(TOYHOUSE)
        .get(`/${username}`)
        .matchHeader('cookie', 'remember_web_x=abc')
        .reply(status, body);
}

test('toyhouse: fixture parses to expected object', async () => {
    nockUser('fixtureuser', 200, USER_HTML);
    const res = await request(app).get('/v2/toyhouse/users/fixtureuser');
    assert.equal(res.status, 200);
    assert.equal(res.body.id, 'fixtureuser');
    assert.equal(res.body.name, 'MDC');
    assert.equal(res.body.avatarUrl, 'https://f2.toyhou.se/file/f2-toyhou-se/users/MDC?1');
    assert.equal(res.body.avatarVersion, '1');
    assert.ok(res.body.profileContent.includes('Hello world'));
    assert.ok(res.body.profileContent.includes('Line one\nLine two'));
    assert.ok(res.body.profileContentHTML.includes('<p>Hello world</p>'));

    assert.equal(res.body.latestCharacters.length, 2);
    const [c1, c2] = res.body.latestCharacters;
    assert.equal(c1.name, 'Dipron (Rocko, Noa & Husky)');
    assert.equal(c1.url, 'https://toyhou.se/27490633.dipron/41459615.rocko-noa-husky');
    assert.equal(c1.id, '27490633');
    assert.equal(c1.imageUrl, 'https://f2.toyhou.se/file/f2-toyhou-se/characters/41459615?1788559105');
    assert.equal(c1.favoritesCount, 1);
    assert.equal(c1.imagesCount, 5);
    assert.equal(c2.name, 'Jota');
    assert.equal(c2.id, '34070195');
    assert.equal(c2.favoritesCount, 3);
    assert.equal(c2.imagesCount, 2);

    // 1 top-level comment with 1 nested reply
    assert.equal(res.body.latestComments.length, 1);
    const comment = res.body.latestComments[0];
    assert.equal(comment.user, 'PuffDragon');
    assert.equal(comment.avatarUrl, 'https://f2.toyhou.se/file/f2-toyhou-se/users/PuffDragon?3');
    assert.equal(comment.url, 'https://toyhou.se/~comments/7710500');
    assert.equal(comment.content, 'Looking to get one of your adopts');
    assert.equal(comment.createdAt, '2021-06-13T19:37:48.000Z');
    assert.equal(comment.createdAtTimestamp, Date.parse('2021-06-13T19:37:48.000Z'));
    assert.equal(comment.replies.length, 1);
    assert.equal(comment.replies[0].user, 'MDC');
    assert.equal(comment.replies[0].content, 'Sure, which one?');
    assert.equal(comment.replies[0].createdAt, '2021-06-15T05:00:00.000Z');

    assert.ok(res.body.latestBulletin);
    assert.equal(res.body.latestBulletin.title, 'Hello bulletin');
    assert.equal(res.body.latestBulletin.url, 'https://toyhou.se/~bulletins/12345.hello');
    assert.equal(res.body.latestBulletin.user, 'MDC');
    assert.ok(res.body.latestBulletin.content.includes('Bulletin'));
    assert.ok(res.body.latestBulletin.contentHTML.includes('body'));
    assert.equal(res.body.latestBulletin.createdAt, '2022-01-01T18:30:00.000Z');
});

test('toyhouse: second request is served from cache', async () => {
    // no second nock registered — a cache miss would fail to connect
    const res = await request(app).get('/v2/toyhouse/users/fixtureuser');
    assert.equal(res.status, 200);
    assert.equal(res.body.name, 'MDC');
});

test('toyhouse: upstream 404 -> 404', async () => {
    nockUser('ghostuser', 404, 'not found');
    const res = await request(app).get('/v2/toyhouse/users/ghostuser');
    assert.equal(res.status, 404);
});

test('toyhouse: upstream 403 challenge HTML -> 502', async () => {
    nockUser('blockeduser', 403, CHALLENGE_HTML);
    const res = await request(app).get('/v2/toyhouse/users/blockeduser');
    assert.equal(res.status, 502);
});

test('toyhouse: 200 without profile marker -> 502', async () => {
    nockUser('emptypage', 200, '<html><body>no profile</body></html>');
    const res = await request(app).get('/v2/toyhouse/users/emptypage');
    assert.equal(res.status, 502);
});

test('toyhouse: profile without characters or comments -> 200 with empty lists', async () => {
    nockUser('nocharacters', 200, '<html><body><div class="content-main"><div class="user-profile"></div></div></body></html>');
    const res = await request(app).get('/v2/toyhouse/users/nocharacters');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.latestCharacters, []);
    assert.deepEqual(res.body.latestComments, []);
    assert.equal(res.body.latestBulletin, null);
    assert.equal(res.body.profileContent, null);
});

test('toyhouse: missing TOYHOUSE_COOKIES -> 503', async () => {
    const saved = process.env.TOYHOUSE_COOKIES;
    delete process.env.TOYHOUSE_COOKIES;
    try {
        const res = await request(app).get('/v2/toyhouse/users/nocookieuser');
        assert.equal(res.status, 503);
    } finally {
        process.env.TOYHOUSE_COOKIES = saved;
    }
});
