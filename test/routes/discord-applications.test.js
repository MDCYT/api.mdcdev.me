const { test } = require('node:test');
const assert = require('node:assert/strict');
const nock = require('nock');
const request = require('supertest');
const { createApp } = require('../helpers/setup');

const app = createApp();

const APP_ID = '110437331902791680';
const OWNER_ID = '80351110224678912';
const MEMBER_ID = '247283469440319488';

const APP = {
    id: APP_ID,
    name: 'Test App',
    icon: 'a_icon',
    description: 'An app',
    flags: 65536,
    bot_public: true,
    bot_require_code_grant: false,
    owner: { id: OWNER_ID, username: 'owner', discriminator: '0001', avatar: null },
    team: {
        id: '744315753397895200',
        icon: 'team_icon_hash',
        name: 'Team',
        owner_user_id: OWNER_ID,
        members: [
            {
                membership_state: 2,
                permissions: ['*'],
                team_id: '744315753397895200',
                user: { id: MEMBER_ID, username: 'member', discriminator: '0002', avatar: null },
            },
        ],
    },
};

const OWNER = { id: OWNER_ID, username: 'owner', discriminator: '0001', avatar: null, public_flags: 0 };
const MEMBER = { id: MEMBER_ID, username: 'member', discriminator: '0002', avatar: null, public_flags: 0 };

function nockApp(id = APP_ID, status = 200, body = APP) {
    return nock('https://discord.com')
        .get(`/api/v10/applications/${id}/rpc`)
        .reply(status, body);
}

function nockUser(id, status = 200, body = OWNER) {
    return nock('https://discord.com').get(`/api/v10/users/${id}`).reply(status, body);
}

test('discord v2 application: team icon, members enriched with v2 format, owner embedded', async () => {
    nockApp();
    nockUser(OWNER_ID, 200, OWNER);
    nockUser(MEMBER_ID, 200, MEMBER);
    nock('https://discord.com').get(`/api/v10/users/${APP_ID}`).reply(404, {});
    const res = await request(app).get(`/v2/discord/applications/${APP_ID}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.id, APP_ID);
    assert.ok(res.body.team);
    assert.equal(res.body.team.iconURL, `https://cdn.discordapp.com/team-icons/${APP.team.id}/team_icon_hash.webp?size=1024`);
    assert.ok(Array.isArray(res.body.team.members));
    // member enriched with the v2 user format (sorted)
    const member = res.body.team.members[0];
    assert.equal(member.user.id, MEMBER_ID);
    assert.equal(member.user.tag, 'member#0002');
    assert.ok(member.user.avatarURL);
    assert.ok(member.user.raw);
    // owner embedded with the v1 user format
    assert.ok(res.body.owner);
    assert.equal(res.body.owner.id, OWNER_ID);
    assert.equal(res.body.owner.tag, 'owner#0001');
    // app id user fetch 404 -> user is null
    assert.equal(res.body.user, null);
});

test('discord v2 application: 404 upstream -> 14001', async () => {
    nockApp('444555666', 404, { message: 'Unknown Application' });
    const res = await request(app).get('/v2/discord/applications/444555666');
    assert.equal(res.status, 404);
    assert.equal(res.body.code, 14001);
});

test('discord v1 application: returns sorted v1 format', async () => {
    const id = '987654321098765';
    nockApp(id, 200, { ...APP, id });
    nockUser(OWNER_ID, 200, OWNER);
    nockUser(MEMBER_ID, 200, MEMBER);
    nock('https://discord.com').get(`/api/v10/users/${id}`).reply(404, {});
    const res = await request(app).get(`/v1/applications/${id}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.id, id);
    assert.equal(res.body.isBotPublic, true);
    assert.ok(Array.isArray(res.body.flags));
    assert.ok(res.body.team);
    const member = res.body.team.members[0];
    assert.equal(member.membershipState, 2);
    assert.equal(member.user.id, MEMBER_ID);
    const keys = Object.keys(res.body);
    assert.deepEqual(keys, [...keys].sort());
});
