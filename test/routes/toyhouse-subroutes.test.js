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
const FIX = (name) => fs.readFileSync(join(__dirname, '..', 'fixtures', 'toyhouse', `${name}.html`));

function nockPage(path, fixture, query = true) {
    let scope = nock(TOYHOUSE)
        .get(path)
        .matchHeader('cookie', 'remember_web_x=abc');
    if (query === true) scope = scope.query(true);
    else if (query) scope = scope.query(query);
    return scope.reply(200, FIX(fixture));
}

test('toyhouse users/:username/characters parses folders, thumbs and pagination', async () => {
    nockPage('/charsuser/characters', 'user-characters');
    const res = await request(app).get('/v2/toyhouse/users/charsuser/characters');
    assert.equal(res.status, 200);
    assert.equal(res.body.username, 'charsuser');
    assert.equal(res.body.page, 1);
    assert.equal(res.body.totalPages, 3);
    assert.equal(res.body.folders.length, 2);
    assert.equal(res.body.folders[0].id, '5645726');
    assert.equal(res.body.folders[0].name, "Main OC's");
    assert.equal(res.body.folders[0].url, 'https://toyhou.se/MDC/characters/folder:5645726');
    assert.equal(res.body.characters.length, 2);
    assert.equal(res.body.characters[0].id, '27490633');
    assert.equal(res.body.characters[0].name, 'Dipron');
    assert.equal(res.body.characters[0].url, 'https://toyhou.se/27490633.dipron');
    assert.equal(res.body.characters[0].favoritesCount, 4);
    assert.equal(res.body.characters[0].imagesCount, 63);
});

test('toyhouse users/:username/characters?folder= forwards folder path', async () => {
    nockPage('/charsuser/characters/folder:all', 'user-characters');
    const res = await request(app).get('/v2/toyhouse/users/charsuser/characters?folder=all');
    assert.equal(res.status, 200);
    assert.equal(res.body.characters.length, 2);
});

test('toyhouse users/:username/favorites parses thumbs and pagination', async () => {
    nockPage('/favuser/favorites', 'user-favorites');
    const res = await request(app).get('/v2/toyhouse/users/favuser/favorites');
    assert.equal(res.status, 200);
    assert.equal(res.body.page, 1);
    assert.equal(res.body.totalPages, 6);
    assert.equal(res.body.characters.length, 1);
    assert.equal(res.body.characters[0].id, '34857006');
    assert.equal(res.body.characters[0].favoritesCount, 12);
});

test('toyhouse users/:username/stats parses dl pairs with dates', async () => {
    nockPage('/statsuser/stats', 'user-stats', null);
    const res = await request(app).get('/v2/toyhouse/users/statsuser/stats');
    assert.equal(res.status, 200);
    assert.equal(res.body.username, 'statsuser');
    assert.equal(res.body.stats.length, 5);
    const reg = res.body.stats.find((s) => s.label === 'Time Registered');
    assert.equal(reg.value, '7 years, 3 months ago');
    assert.equal(reg.date, '2018-08-19T07:48:00.000Z');
    const count = res.body.stats.find((s) => s.label === 'Character Count');
    assert.equal(count.value, '77');
    assert.equal(count.date, null);
});

test('toyhouse users/:username/art parses gallery items', async () => {
    nockPage('/artuser/art', 'user-art');
    const res = await request(app).get('/v2/toyhouse/users/artuser/art');
    assert.equal(res.status, 200);
    assert.equal(res.body.totalPages, 2);
    assert.equal(res.body.images.length, 2);
    const img = res.body.images[0];
    assert.equal(img.id, '103549678');
    assert.equal(img.imageUrl, 'https://f2.toyhou.se/file/f2-toyhou-se/watermarks/103549678_ecPFqRYk3.png?1758923363');
    assert.equal(img.thumbnailUrl, 'https://f2.toyhou.se/file/f2-toyhou-se/thumbnails/103549678_ecP.png?1758923363');
    assert.deepEqual(img.artists, ['deadsheep03']);
    assert.deepEqual(img.characters, [
        { name: 'Dipron', url: 'https://toyhou.se/27490633.dipron' },
        { name: 'Toni The Alligator', url: 'https://toyhou.se/17020509.toni-the-alligator' },
    ]);
    assert.equal(res.body.images[1].id, '103549999');
    assert.deepEqual(res.body.images[1].artists, []);
});

test('toyhouse users/:username/worlds parses world items', async () => {
    nockPage('/worldsuser/worlds', 'user-worlds', null);
    const res = await request(app).get('/v2/toyhouse/users/worldsuser/worlds');
    assert.equal(res.status, 200);
    assert.equal(res.body.worlds.length, 2);
    const w = res.body.worlds[0];
    assert.equal(w.id, '182190');
    assert.equal(w.name, 'Undscand Hills');
    assert.equal(w.url, 'https://toyhou.se/~world/182190.undscand-hills');
    assert.equal(w.imageUrl, 'https://f2.toyhou.se/file/f2-toyhou-se/groups/182190?0');
    assert.equal(w.rank, 'Founder');
});

test('toyhouse users/:username/comments parses comments with replies', async () => {
    nockPage('/commentsuser/comments', 'user-comments');
    const res = await request(app).get('/v2/toyhouse/users/commentsuser/comments');
    assert.equal(res.status, 200);
    assert.equal(res.body.totalPages, 2);
    assert.equal(res.body.comments.length, 1);
    const c = res.body.comments[0];
    assert.equal(c.user, 'PuffDragon');
    assert.equal(c.content, 'Looking to get one of your adopts');
    assert.equal(c.createdAt, '2021-06-13T19:37:48.000Z');
    assert.equal(c.replies.length, 1);
    assert.equal(c.replies[0].user, 'MDC');
});

test('toyhouse users/:username/bulletins parses bulletin list', async () => {
    nockPage('/bulletinsuser/bulletins', 'user-bulletins');
    const res = await request(app).get('/v2/toyhouse/users/bulletinsuser/bulletins');
    assert.equal(res.status, 200);
    assert.equal(res.body.totalPages, 2);
    assert.equal(res.body.bulletins.length, 2);
    const b = res.body.bulletins[0];
    assert.equal(b.title, 'Hello bulletin');
    assert.equal(b.url, 'https://toyhou.se/~bulletins/12345.hello');
    assert.equal(b.user, 'MDC');
    assert.ok(b.content.includes('Bulletin body here'));
    assert.ok(b.contentHTML.includes('<b>body</b>'));
    assert.equal(b.createdAt, '2022-01-01T18:30:00.000Z');
});

test('toyhouse sub-routes: invalid username -> 400', async () => {
    const res = await request(app).get('/v2/toyhouse/users/bad$$name/favorites');
    assert.equal(res.status, 400);
});

test('toyhouse sub-routes: page=0 -> 400', async () => {
    const res = await request(app).get('/v2/toyhouse/users/mdc/favorites?page=0');
    assert.equal(res.status, 400);
});

test('toyhouse sub-routes: page=abc -> 400', async () => {
    const res = await request(app).get('/v2/toyhouse/users/mdc/comments?page=abc');
    assert.equal(res.status, 400);
});

test('toyhouse sub-routes: bad folder -> 400', async () => {
    const res = await request(app).get('/v2/toyhouse/users/mdc/characters?folder=a%20b!');
    assert.equal(res.status, 400);
});

test('toyhouse sub-routes: upstream 404 -> 404', async () => {
    nock(TOYHOUSE)
        .get('/ghostuser/favorites')
        .matchHeader('cookie', 'remember_web_x=abc')
        .query(true)
        .reply(404, '<html></html>');
    const res = await request(app).get('/v2/toyhouse/users/ghostuser/favorites');
    assert.equal(res.status, 404);
});

test('toyhouse sub-routes: second request served from cache', async () => {
    const scope = nockPage('/cacheduser/worlds', 'user-worlds', null);
    const res1 = await request(app).get('/v2/toyhouse/users/cacheduser/worlds');
    assert.equal(res1.status, 200);
    assert.ok(scope.isDone());
    const res2 = await request(app).get('/v2/toyhouse/users/cacheduser/worlds');
    assert.equal(res2.status, 200);
    assert.deepEqual(res2.body, res1.body);
});

test('toyhouse characters/:id parses character page', async () => {
    nockPage('/27490633', 'character', null);
    const res = await request(app).get('/v2/toyhouse/characters/27490633');
    assert.equal(res.status, 200);
    const b = res.body;
    assert.equal(b.id, '27490633');
    assert.equal(b.name, 'Dipron');
    assert.equal(b.url, 'https://toyhou.se/27490633');
    assert.equal(b.owner.username, 'MDC');
    assert.equal(b.owner.url, 'https://toyhou.se/MDC');
    assert.equal(b.owner.avatarUrl, 'https://f2.toyhou.se/file/f2-toyhou-se/users/MDC?1');
    assert.equal(b.creator, 'MDC');
    assert.equal(b.createdAt, '2 years, 6 months ago');
    assert.equal(b.createdAtDate, '2024-05-28T17:47:26.000Z');
    assert.equal(b.favoritesCount, 4);
    // responseHandler sorts primitive arrays
    assert.deepEqual(b.tags, ['Aromantic', 'Male', 'Roblox']);
    assert.equal(b.stats.length, 3);
    assert.deepEqual(b.stats[0], { label: 'Created', value: '2 years, 6 months ago' });
    assert.equal(b.fields.length, 3);
    assert.deepEqual(b.fields[0], { label: 'Name', value: 'Dipron' });
    assert.ok(b.profileContent.includes('Dipron is the main fursona.'));
    assert.ok(b.profileContentHTML.includes('Dipron is the main fursona.'));
    assert.equal(b.images.length, 1);
    assert.equal(b.images[0].id, '181100111');
    assert.deepEqual(b.images[0].artists, ['deadsheep03']);
});

test('toyhouse characters/:id/gallery uses the /<id>./gallery form', async () => {
    nockPage('/27490634./gallery', 'character-gallery');
    const res = await request(app).get('/v2/toyhouse/characters/27490634/gallery');
    assert.equal(res.status, 200);
    assert.equal(res.body.id, '27490634');
    assert.equal(res.body.totalPages, 4);
    assert.equal(res.body.images.length, 2);
    assert.equal(res.body.images[0].id, '181100111');
});

test('toyhouse characters/:id/comments parses comments', async () => {
    nockPage('/27490635./comments', 'character-comments');
    const res = await request(app).get('/v2/toyhouse/characters/27490635/comments');
    assert.equal(res.status, 200);
    assert.equal(res.body.totalPages, 2);
    assert.equal(res.body.comments.length, 1);
    assert.equal(res.body.comments[0].user, 'Lettuce');
    assert.equal(res.body.comments[0].content, 'Nice character!');
});

test('toyhouse characters: bad id -> 400', async () => {
    const res = await request(app).get('/v2/toyhouse/characters/abc');
    assert.equal(res.status, 400);
});

test('toyhouse characters/:id/gallery: page=1001 -> 400', async () => {
    const res = await request(app).get('/v2/toyhouse/characters/27490633/gallery?page=1001');
    assert.equal(res.status, 400);
});

test('toyhouse characters: upstream 404 -> 404', async () => {
    nock(TOYHOUSE)
        .get('/999999999')
        .matchHeader('cookie', 'remember_web_x=abc')
        .query(true)
        .reply(404, '<html></html>');
    const res = await request(app).get('/v2/toyhouse/characters/999999999');
    assert.equal(res.status, 404);
});

test('toyhouse characters/:id/gallery served from cache', async () => {
    const scope = nockPage('/77777777./gallery', 'character-gallery');
    const res1 = await request(app).get('/v2/toyhouse/characters/77777777/gallery');
    assert.equal(res1.status, 200);
    assert.ok(scope.isDone());
    const res2 = await request(app).get('/v2/toyhouse/characters/77777777/gallery');
    assert.equal(res2.status, 200);
    assert.deepEqual(res2.body, res1.body);
});
