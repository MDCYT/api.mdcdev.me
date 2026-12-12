const { test } = require('node:test');
const assert = require('node:assert/strict');
const nock = require('nock');
const request = require('supertest');
const { createApp } = require('../helpers/setup');

const app = createApp();

const GUILD_ID = '613425648685547541';
const OWNER_ID = '80351110224678912';

const GUILD = {
    id: GUILD_ID,
    name: 'Discord Town Hall',
    icon: 'a_icon_hash',
    banner: 'a_banner',
    splash: null,
    discovery_splash: 'a_disc',
    owner_id: OWNER_ID,
    vanity_url_code: 'discord-town-hall',
    widget_channel_id: '441586178752987156',
    home_header: 'a_header',
    features: ['DISCOVERABLE'],
    emojis: [{ id: '1045001721266135111', name: 'wave', animated: false }],
    stickers: [{ id: '749053660419621004', name: 'wave' }],
    roles: [{ id: '568487532449349632', name: 'admin', color: 15277667, hoist: true, managed: false, mentionable: true, permissions: '8', flags: 0 }],
    approximate_member_count: 100,
    approximate_presence_count: 50,
};

const OWNER = {
    id: OWNER_ID,
    username: 'owner',
    discriminator: '0001',
    avatar: null,
    public_flags: 0,
};

function nockGuild(id = GUILD_ID, status = 200, body = GUILD) {
    return nock('https://discord.com')
        .get(`/api/v10/guilds/${id}`)
        .query({ with_counts: 'true' })
        .reply(status, body);
}

function nockUser(id = OWNER_ID, status = 200, body = OWNER) {
    return nock('https://discord.com')
        .get(`/api/v10/users/${id}`)
        .reply(status, body);
}

test('discord v2 guild: returns guild with owner embedded in v1 user format', async () => {
    nockGuild();
    nockUser();
    const res = await request(app).get(`/v2/discord/guilds/${GUILD_ID}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.id, GUILD_ID);
    assert.ok(res.body.owner);
    assert.equal(res.body.owner.id, OWNER_ID);
    assert.equal(res.body.owner.tag, 'owner#0001');
    assert.ok(res.body.owner.isBot === false);
});

test('discord v2 guild: vanityURL/widget fields populated from snake_case keys', async () => {
    const id = '222333444555666';
    nockGuild(id, 200, { ...GUILD, id });
    nockUser();
    const res = await request(app).get(`/v2/discord/guilds/${id}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.vanityURL, 'https://discord.gg/discord-town-hall');
    assert.equal(res.body.widgetURL, `https://discord.com/widget?id=${id}&theme=dark`);
    assert.equal(res.body.widgetJSONURL, `https://discord.com/api/guilds/${id}/widget.json`);
    assert.ok(res.body.homeHeaderURL);
});

test('discord v2 guild: 404 upstream -> 13001', async () => {
    nockGuild('404040', 404, { message: 'Unknown Guild' });
    const res = await request(app).get('/v2/discord/guilds/404040');
    assert.equal(res.status, 404);
    assert.equal(res.body.code, 13001);
});

test('discord v1 guild: returns transformed guild', async () => {
    const id = '111222333444555';
    nockGuild(id, 200, { ...GUILD, id });
    nockUser();
    const res = await request(app).get(`/v1/guilds/${id}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.id, id);
    assert.equal(res.body.ownerId, OWNER_ID);
    assert.ok(res.body.owner);
    assert.equal(res.body.owner.id, OWNER_ID);
});
