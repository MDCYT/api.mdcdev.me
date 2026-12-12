const { Router } = require('express');
const router = Router();

const RateLimit = require('../../../../utils/rate-limit');
const { statusCodeHandler } = require('../../../../utils/status-code-handler');
const { responseHandler } = require('../../../../utils/utils');
const { DiscordAPIError, fetchInvite, formatInviteV2 } = require('../../../../utils/discord/service');

const limit = RateLimit(60, 50, 'v2-discord-invites');

router.get('/:code', limit, async (req, res) => {
    const { code } = req.params;
    const { event } = req.query;
    let data;
    try {
        data = await fetchInvite(code, { eventId: event });
        data = await formatInviteV2(data);
    } catch (e) {
        if (e instanceof DiscordAPIError) return statusCodeHandler({ statusCode: e.code }, res);
        throw e;
    }

    return responseHandler(req.headers.accept, res, data, "invite");
});

module.exports = router;
