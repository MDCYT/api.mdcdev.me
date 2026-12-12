const { Router } = require('express');
const router = Router();

const RateLimit = require('../../../../utils/rate-limit');
const { statusCodeHandler } = require('../../../../utils/status-code-handler');
const { responseHandler } = require('../../../../utils/utils');
const { DiscordAPIError, fetchApplication, formatApplicationV2 } = require('../../../../utils/discord/service');

const limit = RateLimit(15, 25, 'v2-discord-applications');

router.get('/:id', limit, async (req, res) => {
    const { id } = req.params;
    let data;
    try {
        data = await fetchApplication(id, { token: req.headers["discord-bot-token"] });
        data = await formatApplicationV2(data);
    } catch (e) {
        if (e instanceof DiscordAPIError) return statusCodeHandler({ statusCode: e.code }, res);
        throw e;
    }

    return responseHandler(req.headers.accept, res, data, "applications");
});

module.exports = router;
