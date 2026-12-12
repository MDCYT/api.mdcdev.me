const { Router } = require('express');
const router = Router();

const RateLimit = require('../../../utils/rate-limit');
const { statusCodeHandler } = require('../../../utils/status-code-handler');
const { DiscordAPIError, fetchInvite, formatInviteV1 } = require('../../../utils/discord/service');

const limit = RateLimit(60, 50, 'v1-invites');

router.get('/:code', limit, async (req, res) => {
    const { code } = req.params;
    const { event } = req.query;
    let data;
    try {
        data = await fetchInvite(code, { eventId: event });
        data = await formatInviteV1(data);
    } catch (e) {
        if (e instanceof DiscordAPIError) return statusCodeHandler({ statusCode: e.code }, res);
        throw e;
    }

    return res.status(200).json(data);
});

module.exports = router;
