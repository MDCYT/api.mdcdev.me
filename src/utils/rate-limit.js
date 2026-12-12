const rateLimit = require("express-rate-limit");
const { RedisStore } = require("rate-limit-redis");
const config = require("../config");
const { getRedisClient } = require("./db");
const { statusCodeHandler } = require("./status-code-handler");
const { safeEqual } = require("./security");

function skip(req) {
  if (!config.rateLimitEnabled) return true;

  if (
    config.internalApiKey &&
    safeEqual(req.headers["x-api-key"], config.internalApiKey)
  )
    return true;

  if (
    config.rapidApiProxySecret &&
    safeEqual(req.headers["x-rapidapi-proxy-secret"], config.rapidApiProxySecret)
  )
    return true;

  const segments = req.originalUrl.split("?")[0].split("/").filter(Boolean);

  if (
    segments[0] === "v2" &&
    segments[1] === "discord" &&
    req.headers["discord-bot-token"]
  )
    return true;

  return false;
}

function buildStore(name) {
  if (!config.redisUrl) return undefined;
  return new RedisStore({
    prefix: `rl:${name}:`,
    sendCommand: async (...args) => {
      const client = await getRedisClient(1);
      return client.sendCommand(args);
    },
  });
}

module.exports = (minutes = 15, max = 50, name) => {
  if (!name) {
    throw new Error("RateLimit requiere un nombre único");
  }
  return rateLimit({
    windowMs: minutes * 60 * 1000,
    limit: max,
    standardHeaders: "draft-6",
    legacyHeaders: false,
    passOnStoreError: true,
    skip,
    handler: (req, res) => statusCodeHandler({ statusCode: 10001 }, res),
    store: buildStore(name),
  });
};
