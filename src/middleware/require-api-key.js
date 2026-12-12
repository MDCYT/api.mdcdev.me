const config = require('../config');
const { statusCodeHandler } = require('../utils/status-code-handler');
const { safeEqual } = require('../utils/security');

//Requires the x-api-key header to match INTERNAL_API_KEY
function requireApiKey(req, res, next) {
    const key = req.headers['x-api-key'];
    if (!config.internalApiKey || typeof key !== 'string' || !safeEqual(key, config.internalApiKey)) {
        return statusCodeHandler({ statusCode: 401 }, res);
    }
    return next();
}

module.exports = requireApiKey;
