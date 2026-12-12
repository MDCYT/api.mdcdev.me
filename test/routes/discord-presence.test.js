const { test } = require('node:test');
const assert = require('node:assert/strict');
const nock = require('nock');
const request = require('supertest');
const { createApp } = require('../helpers/setup');

const app = createApp();

const LANYARD = 'https://api.lanyard.rest';

// Real-shaped lanyard response (fields as returned by api.lanyard.rest)
const LANYARD_USER = {
    success: true,
    data: {
        discord_user: { id: '1103388964485869609', username: 'mdc_dev' },
        discord_status: 'dnd',
        active_on_discord_desktop: true,
        active_on_discord_web: false,
        active_on_discord_mobile: true,
        active_on_discord_embedded: false,
        activities: [
            {
                type: 4,
                id: 'custom',
                name: 'Custom Status',
                state: 'working on stuff',
                emoji: { name: 'wrench', id: '777888999000111222', animated: true },
            },
            {
                type: 0,
                id: 'act1',
                name: 'Visual Studio Code',
                state: 'Editing index.js',
                details: 'api.mdcdev.me',
                application_id: '383226320970411008',
                created_at: 1700000000000,
                timestamps: { start: 1700000000000, end: 1700003600000 },
                assets: {
                    large_image: 'mp:external/abc123/large.png',
                    large_text: 'VS Code',
                    small_image: '1234567890',
                    small_text: 'Idling',
                },
            },
            {
                type: 2,
                id: 'spotify:1',
                name: 'Spotify',
                created_at: 1700000000000,
            },
        ],
        spotify: {
            track_id: '4uLU6hMCjMI75M1A2tKUQC',
            song: 'Song 2',
            artist: 'Blur',
            album: 'Blur: The Best Of',
            album_art_url: 'https://i.scdn.co/image/art1',
            timestamps: { start: 1700000000000, end: 1700000134000 },
        },
        kv: { location: 'pe' },
    },
};

test('discord users/:id/presence returns mapped presence', async () => {
    nock(LANYARD).get('/v1/users/1103388964485869609').reply(200, LANYARD_USER);
    const res = await request(app).get('/v2/discord/users/1103388964485869609/presence');
    assert.equal(res.status, 200);
    const b = res.body;
    assert.equal(b.id, '1103388964485869609');
    assert.equal(b.status, 'dnd');
    assert.deepEqual(b.activeOn, { desktop: true, web: false, mobile: true, embedded: false, vr: false });
    // custom status from type-4 activity
    assert.equal(b.customStatus.text, 'working on stuff');
    assert.equal(b.customStatus.emoji.name, 'wrench');
    assert.equal(b.customStatus.emoji.animated, true);
    assert.equal(b.customStatus.emoji.url, 'https://cdn.discordapp.com/emojis/777888999000111222.gif');
    // activities exclude type 4 and spotify
    assert.equal(b.activities.length, 1);
    const act = b.activities[0];
    assert.equal(act.name, 'Visual Studio Code');
    assert.equal(act.type, 0);
    assert.equal(act.applicationId, '383226320970411008');
    assert.equal(act.createdAt, '2023-11-14T22:13:20.000Z');
    assert.equal(act.timestamps.end, '2023-11-14T23:13:20.000Z');
    assert.equal(act.assets.largeImage, 'https://media.discordapp.net/external/abc123/large.png');
    assert.equal(act.assets.smallImage, 'https://cdn.discordapp.com/app-assets/383226320970411008/1234567890.png');
    // spotify
    assert.equal(b.spotify.trackId, '4uLU6hMCjMI75M1A2tKUQC');
    assert.equal(b.spotify.song, 'Song 2');
    assert.equal(b.spotify.start, '2023-11-14T22:13:20.000Z');
    assert.deepEqual(b.kv, { location: 'pe' });
});

test('discord presence: unmonitored user -> 11001', async () => {
    nock(LANYARD).get('/v1/users/999999999999999999').reply(404, {
        success: false,
        error: { code: 'user_not_monitored', message: 'User is not being monitored' },
    });
    const res = await request(app).get('/v2/discord/users/999999999999999999/presence');
    assert.equal(res.status, 404);
    assert.equal(res.body.code, 11001);
});

test('discord presence: bad id -> 400', async () => {
    assert.equal((await request(app).get('/v2/discord/users/abc/presence')).status, 400);
    assert.equal((await request(app).get('/v2/discord/users/123/presence')).status, 400);
});

test('discord presence: upstream error -> 502', async () => {
    nock(LANYARD).get('/v1/users/888888888888888888').reply(500, 'oops');
    const res = await request(app).get('/v2/discord/users/888888888888888888/presence');
    assert.equal(res.status, 502);
});

test('discord presence: second request served from cache', async () => {
    const scope = nock(LANYARD).get('/v1/users/777777777777777777').reply(200, LANYARD_USER);
    const res1 = await request(app).get('/v2/discord/users/777777777777777777/presence');
    assert.equal(res1.status, 200);
    assert.ok(scope.isDone());
    const res2 = await request(app).get('/v2/discord/users/777777777777777777/presence');
    assert.equal(res2.status, 200);
    assert.equal(res2.body.status, 'dnd');
});
