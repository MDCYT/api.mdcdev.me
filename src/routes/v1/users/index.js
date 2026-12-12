const { Router } = require('express');
const router = Router();

const { Image } = require('../../../utils/discord/images');
const RateLimit = require('../../../utils/rate-limit');
const { statusCodeHandler } = require('../../../utils/status-code-handler');
const { DiscordAPIError, fetchUser, formatUserV1 } = require('../../../utils/discord/service');

const limit = RateLimit(15, 50, 'v1-users');

router.get('/:id/avatar', limit, async (req, res) => {
    // Get data from /:id
    const { id } = req.params;
    let data;
    try {
        data = await fetchUser(id);
    } catch (e) {
        if (e instanceof DiscordAPIError) return statusCodeHandler({ statusCode: e.code }, res);
        throw e;
    }

    let avatar = data.avatar ? new Image("UserAvatar", data.id, data.avatar) : new Image("DefaultUserAvatar", (data.discriminator === "0" || !data.discriminator) ? data.id : data.discriminator, { format: "png" });

    res.redirect(avatar.url)


})

router.get('/:id/banner', limit, async (req, res) => {
    // Get data from /:id
    const { id } = req.params;
    let data;
    try {
        data = await fetchUser(id);
    } catch (e) {
        if (e instanceof DiscordAPIError) return statusCodeHandler({ statusCode: e.code }, res);
        throw e;
    }

    let banner = data.banner ? new Image("UserBanner", data.id, data.banner) : null;

    if(banner) return res.redirect(banner.url)
    return statusCodeHandler({ statusCode: 11001 }, res);

})

router.get('/:id', limit, async (req, res) => {
    const { id } = req.params;
    let data;
    try {
        data = await fetchUser(id);
    } catch (e) {
        if (e instanceof DiscordAPIError) return statusCodeHandler({ statusCode: e.code }, res);
        throw e;
    }

    //Return the user object
    res.json(formatUserV1(data));

});

module.exports = router;
