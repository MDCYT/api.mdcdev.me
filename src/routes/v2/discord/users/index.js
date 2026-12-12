const { Router } = require('express');
const router = Router();

const { Image } = require('../../../../utils/discord/images');
const RateLimit = require('../../../../utils/rate-limit');
const { statusCodeHandler } = require('../../../../utils/status-code-handler');
const { responseHandler } = require('../../../../utils/utils');
const { DiscordAPIError, fetchUser, formatUserV2 } = require('../../../../utils/discord/service');

const limit = RateLimit(15, 50, 'v2-discord-users');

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
