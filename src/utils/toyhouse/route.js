const { statusCodeHandler } = require('../status-code-handler');
const { responseHandler } = require('../utils');

const PAGE_MAX = 1000;

const parsePageQuery = (value) => {
    if (value === undefined) return 1;
    const n = Number(value);
    return Number.isInteger(n) && n >= 1 && n <= PAGE_MAX ? n : null;
};

/**
 * Manejador común para las rutas de Toyhouse:
 * validate(req) -> params o null (400), key(params) -> clave de caché,
 * load(params) -> data; errores del load van a statusCodeHandler.
 */
const toyhouseRoute = ({ cache, root, validate, key, load }) => async (req, res) => {
    const params = validate(req);
    if (params === null) {
        return statusCodeHandler({ statusCode: 400 }, res);
    }

    const cacheKey = key(params);
    const cached = await cache.get(cacheKey);
    if (cached) {
        return responseHandler(req.headers.accept, res, cached, root);
    }

    try {
        const data = await load(params);
        await cache.set(cacheKey, data);
        return responseHandler(req.headers.accept, res, data, root);
    } catch (err) {
        return statusCodeHandler({ statusCode: err.statusCode || 502 }, res);
    }
};

module.exports = { parsePageQuery, toyhouseRoute };
