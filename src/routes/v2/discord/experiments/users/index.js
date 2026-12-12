const { Router } = require('express');
const router = Router();

const { getEspecificRollouts } = require('../../../../../utils/discord/rollouts');
const RateLimit = require('../../../../../utils/rate-limit');
const { statusCodeHandler } = require('../../../../../utils/status-code-handler');
const { responseHandler } = require('../../../../../utils/utils');
const { DiscordAPIError, fetchRollouts } = require('../../../../../utils/discord/service');

const limit = RateLimit(1, 60, 'v2-discord-experiments-users');

router.get('/', limit, async (req, res) => {
    let data;
    try {
        data = await fetchRollouts();
    } catch (e) {
        if (e instanceof DiscordAPIError) return statusCodeHandler({ statusCode: e.code }, res);
        throw e;
    }

    return responseHandler(req.headers.accept, res, getEspecificRollouts(data, "user"), "experiments");
});

module.exports = router;
