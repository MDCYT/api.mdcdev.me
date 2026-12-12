const { Router } = require('express');
const router = Router();

const RateLimit = require('../../../utils/rate-limit');
const { statusCodeHandler } = require('../../../utils/status-code-handler');
const { DiscordAPIError, fetchApplication, formatApplicationV1 } = require('../../../utils/discord/service');

const limit = RateLimit(15, 25, 'v1-applications');

router.get('/:id', limit, async (req, res) => {
    const { id } = req.params;
    let data;
    try {
        data = await fetchApplication(id);
        data = await formatApplicationV1(data);
    } catch (e) {
        if (e instanceof DiscordAPIError) return statusCodeHandler({ statusCode: e.code }, res);
        throw e;
    }

    return res.status(200).json(data);
});

module.exports = router;
