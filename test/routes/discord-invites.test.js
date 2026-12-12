const { test } = require('node:test');
const assert = require('node:assert/strict');
const nock = require('nock');
const request = require('supertest');
const { createApp } = require('../helpers/setup');

const app = createApp();

const INVITER = {
    id: '80351110224678912',
    username: 'inviter',
    discriminator: '0001',
    avatar: null,
    public_flags: 0,
};

const BASE_INVITE = {
    code: 'abc123',
    type: 0,
    guild: {
        id: '613425648685547541',
        name: 'Test Guild',
        icon: null,
        features: ['COMMUNITY'],
        vanity_url_code: 'testguild',
        nsfw_level: 0,
        premium_subscription_count: 14,
        verification_level: 2,
    },
    channel: { id: '441586178752987156', name: 'general', type: 0 },
    inviter: INVITER,
    approximate_member_count: 10,
    approximate_presence_count: 5,
};

function nockInvite(code, status, body, times = 1) {
    return nock('https://discord.com')
        .get(`/api/v10/invites/${code}`)
        .query((q) => q.with_counts === 'true')
        .times(times)
        .reply(status, body);
}

function nockUser(id, status = 200, body = INVITER) {
    return nock('https://discord.com').get(`/api/v10/users/${id}`).reply(status, body);
}

test('discord v1 invite: returns transformed invite with inviter in v1 format', async () => {
    nockInvite('abc123', 200, { ...BASE_INVITE, code: 'abc123' });
    nockUser(INVITER.id);
    const res = await request(app).get('/v1/invites/abc123');
    assert.equal(res.status, 200);
    assert.equal(res.body.code, 'abc123');
    assert.equal(res.body.inviteURL, 'https://discord.gg/abc123');
    assert.ok(res.body.inviter);
    assert.equal(res.body.inviter.id, INVITER.id);
    assert.equal(res.body.inviter.tag, 'inviter#0001');
    assert.ok(res.body.guild);
    assert.equal(res.body.guild.isDiscoverable, false);
    assert.equal(res.body.expiresIn, -1);
});

test('discord v1 invite: expired invite -> 12003', async () => {
    const past = new Date(Date.now() - 60000).toISOString();
    nockInvite('expired1', 200, { ...BASE_INVITE, code: 'expired1', expires_at: past });
    const res = await request(app).get('/v1/invites/expired1');
    assert.equal(res.status, 404);
    assert.equal(res.body.code, 12003);
});

test('discord v1 invite: invalid code -> 12001 after retry without token', async () => {
    nockInvite('notexist', 404, { message: 'Unknown Invite' }, 2);
    const res = await request(app).get('/v1/invites/notexist');
    assert.equal(res.status, 400);
    assert.equal(res.body.code, 12001);
});

test('discord v2 invite: scheduled event with start/end does not crash', async () => {
    const start = new Date(Date.now() + 3600000).toISOString();
    const end = new Date(Date.now() + 7200000).toISOString();
    const invite = {
        ...BASE_INVITE,
        code: 'event1',
        inviter: undefined,
        guild_scheduled_event: {
            id: '1039900413886300191',
            guild_id: '613425648685547541',
            channel_id: '441586178752987156',
            creator_id: INVITER.id,
            scheduled_start_time: start,
            scheduled_end_time: end,
            privacy_level: 2,
            entity_type: 3,
            entity_id: null,
            entity_metadata: { location: 'Somewhere' },
            user_count: 12,
            status: 1,
            sku_ids: [],
        },
    };
    delete invite.inviter;
    nockInvite('event1', 200, invite);
    nockUser(INVITER.id);
    const res = await request(app).get('/v2/discord/invites/event1');
    assert.equal(res.status, 200);
    assert.equal(res.body.guildScheduledEvent.eventDurationTimestamp, 3600000);
    assert.ok(res.body.guildScheduledEvent.eventDuration);
    assert.equal(res.body.guildScheduledEvent.creatorId, INVITER.id);
    assert.ok(res.body.guildScheduledEvent.creator);
    assert.equal(res.body.guildScheduledEvent.creator.tag, 'inviter#0001');
});

test('discord v2 invite: event without end time -> null duration', async () => {
    const invite = {
        ...BASE_INVITE,
        code: 'event2',
        guild_scheduled_event: {
            id: '1039900413886300191',
            guild_id: '613425648685547541',
            channel_id: null,
            scheduled_start_time: '2025-01-01T00:00:00.000Z',
            scheduled_end_time: null,
        },
    };
    delete invite.inviter;
    nockInvite('event2', 200, invite);
    const res = await request(app).get('/v2/discord/invites/event2');
    assert.equal(res.status, 200);
    assert.equal(res.body.guildScheduledEvent.eventDuration, null);
});

test('discord v2 invite: guild without features does not crash', async () => {
    const invite = { ...BASE_INVITE, code: 'nofeat', guild: { ...BASE_INVITE.guild } };
    delete invite.guild.features;
    delete invite.inviter;
    nockInvite('nofeat', 200, invite);
    const res = await request(app).get('/v2/discord/invites/nofeat');
    assert.equal(res.status, 200);
    assert.equal(res.body.guild.isDiscoverable, false);
});

test('discord v2 invite: target_application embedded in v1 application format', async () => {
    const appId = '110437331902791680';
    const invite = { ...BASE_INVITE, code: 'appinv', target_application: { id: appId, name: 'My App' } };
    delete invite.inviter;
    nockInvite('appinv', 200, invite);
    nock('https://discord.com')
        .get(`/api/v10/applications/${appId}/rpc`)
        .reply(200, { id: appId, name: 'My App', icon: null, flags: 0 });
    const res = await request(app).get('/v2/discord/invites/appinv');
    assert.equal(res.status, 200);
    assert.ok(res.body.targetApplication);
    assert.equal(res.body.targetApplication.id, appId);
});
