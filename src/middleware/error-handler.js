const { statusCodeHandler } = require('../utils/status-code-handler');
const { customErrorCodes } = require('../utils/error-codes');

module.exports = (err, req, res, next) => {
    if (res.headersSent) {
        return next(err);
    }

    let statusCode = 500;

    if (err && err.type === 'entity.parse.failed') {
        statusCode = 400;
    } else if (err && err.type === 'entity.too.large') {
        statusCode = 413;
    } else {
        const candidate = Number(err && (err.status || err.statusCode));
        if (Number.isInteger(candidate) && candidate >= 400 && candidate < 500) {
            statusCode = customErrorCodes[candidate] ? candidate : 400;
        }
    }

    if (statusCode >= 500) {
        console.error(`${req.method} ${req.originalUrl} ->`, err && err.stack);
    }

    return statusCodeHandler({ statusCode }, res);
};
