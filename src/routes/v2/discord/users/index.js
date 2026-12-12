const { Router } = require('express');
const router = Router();
const axios = require('axios');

const config = require('../../../../config');
const { Image } = require('../../../../utils/discord/images');
const { Cache } = require('../../../../utils/cache');
const RateLimit = require('../../../../utils/rate-limit');
const { statusCodeHandler } = require('../../../../utils/status-code-handler');
const { responseHandler } = require('../../../../utils/utils');
const { DiscordAPIError, fetchUser, formatUserV2 } = require('../../../../utils/discord/service');

const limit = RateLimit(15, 50, 'v2-discord-users');
const presenceLimit = RateLimit(1, 60, 'v2-discord-users-presence');
const presenceCache = new Cache("discord-presence", 0, 15);

const toISO = (ms) => (Number.isFinite(Number(ms)) ? new Date(Number(ms)).toISOString() : null);

const resolveAssetUrl = (asset, applicationId) => {
    if (!asset) return null;
    if (asset.startsWith('mp:')) return `https://media.discordapp.net/${asset.slice(3)}`;
    if (asset.startsWith('spotify:')) return `https://i.scdn.co/image/${asset.slice(8)}`;
    return `https://cdn.discordapp.com/app-assets/${applicationId}/${asset}.png`;
};

router.get('/:id/presence', presenceLimit, async (req, res) => {
    const { id } = req.params;
    if (!/^\d{17,20}$/.test(id)) {
        return statusCodeHandler({ statusCode: 400 }, res);
    }

    let data = await presenceCache.get(id);
    if (!data) {
        let response;
        try {
            response = await axios.get(`https://api.lanyard.rest/v1/users/${id}`, {
                timeout: config.httpTimeoutMs,
                validateStatus: () => true,
            });
        } catch {
            return statusCodeHandler({ statusCode: 502 }, res);
        }

        if (response.data?.error?.code === 'user_not_monitored' || response.status === 404) {
            return statusCodeHandler({ statusCode: 11001 }, res);
        }
        if (response.status !== 200 || !response.data?.success || !response.data?.data) {
            console.warn('Discord presence: estado inesperado', response.status, 'para', id);
            return statusCodeHandler({ statusCode: 502 }, res);
        }

        const d = response.data.data;

        const customActivity = (d.activities || []).find((a) => a.type === 4);
        const customStatus = customActivity
            ? {
                text: customActivity.state ?? null,
                emoji: customActivity.emoji
                    ? {
                        name: customActivity.emoji.name ?? null,
                        id: customActivity.emoji.id ?? null,
                        animated: customActivity.emoji.animated ?? false,
                        url: customActivity.emoji.id
                            ? `https://cdn.discordapp.com/emojis/${customActivity.emoji.id}.${customActivity.emoji.animated ? 'gif' : 'png'}`
                            : null,
                    }
                    : null,
            }
            : null;

        const activities = (d.activities || [])
            .filter((a) => a.type !== 4 && a.name !== 'Spotify' && a.id !== 'spotify:1')
            .map((a) => ({
                type: a.type,
                name: a.name,
                state: a.state ?? null,
                details: a.details ?? null,
                applicationId: a.application_id ?? null,
                createdAt: toISO(a.created_at),
                timestamps: a.timestamps
                    ? { start: toISO(a.timestamps.start), end: toISO(a.timestamps.end) }
                    : null,
                assets: a.assets
                    ? {
                        largeImage: resolveAssetUrl(a.assets.large_image, a.application_id),
                        largeText: a.assets.large_text ?? null,
                        smallImage: resolveAssetUrl(a.assets.small_image, a.application_id),
                        smallText: a.assets.small_text ?? null,
                    }
                    : null,
            }));

        data = {
            id,
            status: d.discord_status ?? null,
            activeOn: {
                desktop: d.active_on_discord_desktop ?? false,
                web: d.active_on_discord_web ?? false,
                mobile: d.active_on_discord_mobile ?? false,
                embedded: d.active_on_discord_embedded ?? false,
                vr: d.active_on_discord_vr ?? false,
            },
            customStatus,
            activities,
            spotify: d.spotify
                ? {
                    trackId: d.spotify.track_id ?? null,
                    song: d.spotify.song ?? null,
                    artist: d.spotify.artist ?? null,
                    album: d.spotify.album ?? null,
                    albumArtUrl: d.spotify.album_art_url ?? null,
                    start: toISO(d.spotify.timestamps?.start),
                    end: toISO(d.spotify.timestamps?.end),
                }
                : null,
            kv: d.kv ?? {},
        };

        await presenceCache.set(id, data);
    }

    return responseHandler(req.headers.accept, res, data, "presence");

});

router.get('/:id', limit, async (req, res) => {
    const { id } = req.params;
    let data;
    try {
        data = await fetchUser(id, { token: req.headers["discord-bot-token"] });
    } catch (e) {
        if (e instanceof DiscordAPIError) return statusCodeHandler({ statusCode: e.code }, res);
        throw e;
    }

    return responseHandler(req.headers.accept, res, formatUserV2(data), "user");

});

router.get(/\/(\d+)\/avatar(?:\.(\w+))?$/, limit, async (req, res) => {
    // Get data from /:id
    const id = req.params[0];
    let ext = req.params[1];

    // If is not gif, webp or png, set it to png, if it's not seted, not set nothing
    if (ext && !["gif", "webp", "png"].includes(ext)) ext = "png";

    let data;
    try {
        data = await fetchUser(id, { token: req.headers["discord-bot-token"] });
    } catch (e) {
        if (e instanceof DiscordAPIError) return statusCodeHandler({ statusCode: e.code }, res);
        throw e;
    }

    let avatar = data.avatar ? new Image("UserAvatar", data.id, data.avatar, { format: ext }) : new Image("DefaultUserAvatar", (data.discriminator === "0" || !data.discriminator) ? data.id : data.discriminator, { format: "png" });

    res.redirect(avatar.url)


})

router.get(/\/(\d+)\/banner(?:\.(\w+))?$/, limit, async (req, res) => {
    // Get data from /:id
    const id = req.params[0];
    let ext = req.params[1];

    // If is not gif, webp or png, set it to png, if it's not seted, not set nothing
    if (ext && !["gif", "webp", "png"].includes(ext)) ext = "png";

    let data;
    try {
        data = await fetchUser(id, { token: req.headers["discord-bot-token"] });
    } catch (e) {
        if (e instanceof DiscordAPIError) return statusCodeHandler({ statusCode: e.code }, res);
        throw e;
    }

    let banner = data.banner ? new Image("UserBanner", data.id, data.banner, { format: ext }) : null;
    if(banner) return res.redirect(banner.url)
    return statusCodeHandler({ statusCode: 11004 }, res);

})

router.get(/\/(\d+)\/(?:avatar-decoration|avatardecoration|avatar-decorator|avatardecorator)(?:\.(\w+))?$/, limit, async (req, res) => {

    const id = req.params[0].replace(/\//g, '');
    let ext = req.params[1] || "png";

    if (!["webp", "png"].includes(ext)) ext = "png";

    let data;
    try {
        data = await fetchUser(id, { token: req.headers["discord-bot-token"] });
    } catch (e) {
        if (e instanceof DiscordAPIError) return statusCodeHandler({ statusCode: e.code }, res);
        throw e;
    }

    let avatarDecoration = data.avatar_decoration_data?.asset ? new Image("AvatarDecoration", data.avatar_decoration_data.asset, {format: ext}) : null;

    if(avatarDecoration) return res.redirect(avatarDecoration.url)
    return statusCodeHandler({ statusCode: 11004 }, res);
})

router.get(/\/(\d+)\/(?:clan-badge|clanbadge)(?:\.(\w+))?$/, limit, async (req, res) => {
    const id = req.params[0].replace(/\//g, '');
    let ext = req.params[1] || "png";

    if (!["webp", "png", "gif"].includes(ext)) ext = "png";

    let data;
    try {
        data = await fetchUser(id, { token: req.headers["discord-bot-token"] });
    } catch (e) {
        if (e instanceof DiscordAPIError) return statusCodeHandler({ statusCode: e.code }, res);
        throw e;
    }

    let clanBadge = data.clan ? new Image("ClanBadge", data.clan.identity_guild_id, data.clan.badge, {format: ext}) : null;

    if(clanBadge) return res.redirect(clanBadge.url)
    return statusCodeHandler({ statusCode: 11004 }, res);
})

module.exports = router;
