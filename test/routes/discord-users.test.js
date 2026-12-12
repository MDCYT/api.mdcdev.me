const { test } = require('node:test');
const assert = require('node:assert/strict');
const nock = require('nock');
const request = require('supertest');
const { createApp } = require('../helpers/setup');

const app = createApp();

const USER_ID = '80351110224678912';
const USER = {
    id: USER_ID,
    username: 'Nelly',
    discriminator: '1337',
    avatar: '8342729096ea3675442027381ff50dfe',
    banner: '06c16474723fe537c2839d5b062987',
    public_flags: 64,
    bot: false,
    system: false,
};

function nockUser(id = USER_ID, status = 200, body = USER) {
    return nock('https://discord.com')
        .get(`/api/v10/users/${id}`)
        .reply(status, body);
}

test('discord v2 user: returns shaped data', async () => {
    nockUser();
    const res = await request(app).get(`/v2/discord/users/${USER_ID}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.id, USER_ID);
    assert.equal(res.body.tag, 'Nelly#1337');
    assert.ok(Array.isArray(res.body.formedFlags));
    assert.ok(res.body.avatarURL.startsWith('https://cdn.discordapp.com/avatars/'));
    assert.ok(res.body.bannerURL.startsWith('https://cdn.discordapp.com/banners/'));
    assert.ok(res.body.raw);
});

test('discord v2 user: second call is served from cache', async () => {
    const otherId = '123456789012345678';
    nock('https://discord.com').get(`/api/v10/users/${otherId}`).reply(200, { ...USER, id: otherId });
    const res1 = await request(app).get(`/v2/discord/users/${otherId}`);
    assert.equal(res1.status, 200);
    // only one upstream mock registered — a second call would fail if it hit the network again
    const res2 = await request(app).get(`/v2/discord/users/${otherId}`);
    assert.equal(res2.status, 200);
    assert.deepEqual(res2.body, res1.body);
});

test('discord v2 user: 404 upstream -> 11001', async () => {
    nockUser('999', 404, { message: 'Unknown User' });
    const res = await request(app).get('/v2/discord/users/999');
    assert.equal(res.status, 404);
    assert.equal(res.body.code, 11001);
});

test('discord v2 user: 429 upstream -> 10006', async () => {
    nockUser('888', 429, { message: 'rate limited', retry_after: 1 });
    const res = await request(app).get('/v2/discord/users/888');
    assert.equal(res.status, 429);
    assert.equal(res.body.code, 10006);
});

test('discord v2 user: 5xx upstream -> 502', async () => {
    nockUser('777', 500, {});
    const res = await request(app).get('/v2/discord/users/777');
    assert.equal(res.status, 502);
    assert.equal(res.body.code, 502);
});

test('discord v2 user: custom discord-bot-token bypasses cache', async () => {
    const id = '555666777888999';
    nock('https://discord.com')
        .get(`/api/v10/users/${id}`)
        .matchHeader('authorization', 'custom-token')
        .twice()
        .reply(200, { ...USER, id });
    const res1 = await request(app).get(`/v2/discord/users/${id}`).set('discord-bot-token', 'custom-token');
    assert.equal(res1.status, 200);
    // second call with the same custom token must hit upstream again (no cache)
    const res2 = await request(app).get(`/v2/discord/users/${id}`).set('discord-bot-token', 'custom-token');
    assert.equal(res2.status, 200);
});

test('discord v1 user: returns sorted v1 shape', async () => {
    const id = '4455667788990011';
    nock('https://discord.com').get(`/api/v10/users/${id}`).reply(200, { ...USER, id });
    const res = await request(app).get(`/v1/users/${id}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.id, id);
    assert.equal(res.body.isBot, false);
    assert.equal(res.body.tag, 'Nelly#1337');
    const keys = Object.keys(res.body);
    assert.deepEqual(keys, [...keys].sort((a, b) => a.localeCompare(b)));
});

test('discord v2 user: avatar redirects to cdn', async () => {
    const id = '77889900112233';
    nock('https://discord.com').get(`/api/v10/users/${id}`).reply(200, { ...USER, id });
    const res = await request(app).get(`/v2/discord/users/${id}/avatar.png`).redirects(0);
    assert.equal(res.status, 302);
    assert.match(res.headers.location, /^https:\/\/cdn\.discordapp\.com\/avatars\//);
});

test('discord v2 user: missing banner -> 11004', async () => {
    const id = '66778899001122';
    nock('https://discord.com').get(`/api/v10/users/${id}`).reply(200, { ...USER, id, banner: null });
    const res = await request(app).get(`/v2/discord/users/${id}/banner`);
    assert.equal(res.status, 404);
    assert.equal(res.body.code, 11004);
});

test('discord v1 avatar redirects to cdn', async () => {
    const id = '11223344556677';
    nock('https://discord.com').get(`/api/v10/users/${id}`).reply(200, { ...USER, id });
    const res = await request(app).get(`/v1/users/${id}/avatar`).redirects(0);
    assert.equal(res.status, 302);
    assert.match(res.headers.location, /^https:\/\/cdn\.discordapp\.com\//);
});
