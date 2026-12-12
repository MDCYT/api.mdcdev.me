const { Router } = require('express');
const router = Router();

const { getEspecificRollouts } = require('../../../../utils/discord/rollouts');
const RateLimit = require('../../../../utils/rate-limit');
const { statusCodeHandler } = require('../../../../utils/status-code-handler');
const { DiscordAPIError, fetchRollouts } = require('../../../../utils/discord/service');

const limit = RateLimit(1, 60, 'v1-experiments-guilds');

router.get('/', limit, async (req, res) => {
    let data;
    try {
        data = await fetchRollouts();
    } catch (e) {
        if (e instanceof DiscordAPIError) return statusCodeHandler({ statusCode: e.code }, res);
        throw e;
    }

    return res.json(getEspecificRollouts(data, "guild"));

});

module.exports = router;
