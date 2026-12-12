const { Router } = require('express');
const router = Router();

const RateLimit = require('../../../../utils/rate-limit');
const { statusCodeHandler } = require('../../../../utils/status-code-handler');
const { responseHandler } = require('../../../../utils/utils');
const { DiscordAPIError, fetchGuild, formatGuildV2 } = require('../../../../utils/discord/service');

const limit = RateLimit(60, 50, 'v2-discord-guilds');

router.get('/:id', limit, async (req, res) => {
    const { id } = req.params;
    let data;
    try {
        data = await fetchGuild(id);
    } catch (e) {
        if (e instanceof DiscordAPIError) return statusCodeHandler({ statusCode: e.code }, res);
        throw e;
    }

    data = await formatGuildV2(data);

    return responseHandler(req.headers.accept, res, data, "guild");
});

module.exports = router;
