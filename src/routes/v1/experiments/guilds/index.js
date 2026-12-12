const { Router } = require('express');
const router = Router();
const axios = require('axios');

const { getEspecificRollouts } = require('../../../../utils/discord/rollouts');
const RateLimit = require('../../../../utils/rate-limit');
const { statusCodeHandler } = require('../../../../utils/status-code-handler');
const { Cache } = require('../../../../utils/cache');

const cache = new Cache("discord-guild-rollouts", 4, 60 * 60 * 1)

const limit = RateLimit(1, 60, 'v1-experiments-guilds');

router.get('/', limit, async (req, res) => {
    let data = await cache.get('guild-rollouts');
    if (!data) await await axios.get(req.protocol + '://' + req.get('host') + "/v1/experiments").then(async response => {
        if (response.status === 200) {
            await cache.set('rollouts', response.data);
            data = response.data;
        } else {
            return statusCodeHandler({ statusCode: response.status }, res);
        }
    }).catch(err => {
        return;
    }
    );

    if(!data) return statusCodeHandler({ statusCode: 503 }, res);

    return res.json(getEspecificRollouts(data, "guild"));

});

module.exports = router;