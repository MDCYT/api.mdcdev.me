const { Router } = require("express");
const router = Router();
const axios = require("axios");
const cheerio = require("cheerio");

const config = require("../../../../config");
const { Cache } = require('../../../../utils/cache');
const RateLimit = require('../../../../utils/rate-limit');
const { statusCodeHandler } = require('../../../../utils/status-code-handler');
const { responseHandler } = require('../../../../utils/utils');

const userCache = new Cache("toyhouse-users", 0, 60 * 60 * 24 * 1.5);

const limit = RateLimit(15, 50, 'v2-toyhouse-users');

const TOYHOUSE_BASE = "https://toyhou.se";

// innerText-like text extraction: block elements and <br> become newlines
const innerText = ($, el) => {
    const $clone = $(el).clone();
    $clone.find("br").replaceWith("\n");
    $clone.find("p, div, li, h1, h2, h3, h4, h5, h6, tr, blockquote").after("\n");
    return $clone.text()
        .split("\n")
        .map((line) => line.replace(/[ \t]+/g, " ").trim())
        .join("\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
};

const parseTime = (timeElement) => {
    let timeString = (timeElement.attr("data-original-title") || timeElement.attr("title") || "").trim();
    if (timeString && !/[-+]\d{2}:\d{2}$/.test(timeString)) {
        timeString = `${timeString}-08:00`;
    }
    const time = timeString ? new Date(timeString) : new Date();
    return time;
};

const parseComment = ($, element) => {
    const $el = $(element);
    const contentElement = $el.find(".user-content").first();
    const content = contentElement.length
        ? innerText($, contentElement)
        : "Deleted content";

    const userBadge = $el.find(".forum-post-user-badge a").first();
    const user = userBadge.length ? userBadge.text().trim() : null;
    const avatar = $el.find(".forum-post-avatar img").first().attr("src") || null;

    const permalink = $el.find(".forum-post-permalink").first().attr("href");
    const url = permalink ? new URL(permalink, TOYHOUSE_BASE).href : undefined;
    const time = parseTime($el.find(".forum-post-time > abbr").first());

    // Las respuestas viven en el siguiente hermano .comment-replies
    const $next = $el.next();
    const replies = $next.length && $next.hasClass("comment-replies")
        ? $next.find(".comment.forum-post").toArray().map((reply) => parseComment($, reply))
        : [];

    return {
        user,
        avatarUrl: avatar,
        url,
        content: content.trim(),
        createdAt: time.toISOString(),
        createdAtTimestamp: time.getTime(),
        replies,
    };
};

const parseBulletin = ($) => {
    const wrapper = $(".bulletin-wrapper").first();
    if (!wrapper.length) return null;
    try {
        const titleEl = wrapper.find(".bulletin-title a").first();
        const postEl = wrapper.find(".bulletin-post").first();
        const time = parseTime(wrapper.find(".bulletin-time > abbr").first());
        return {
            title: titleEl.text().trim(),
            url: titleEl.attr("href") ? new URL(titleEl.attr("href"), TOYHOUSE_BASE).href : undefined,
            content: postEl.length ? innerText($, postEl) : null,
            contentHTML: postEl.length ? postEl.html() : null,
            avatarUrl: wrapper.find(".bulletin-header-avatar img").first().attr("src"),
            user: wrapper.find(".bulletin-user-badge a").first().text().trim(),
            createdAt: time.toISOString(),
            createdAtTimestamp: time.getTime(),
        };
    } catch {
        return null;
    }
};

router.get("/:username", limit, async (req, res) => {
  let { username } = req.params;
  username = username.toLowerCase();

  let data = await userCache.get(username);

  if (data) {
    return responseHandler(req.headers.accept, res, data, "user");
  }

  if (!process.env.TOYHOUSE_COOKIES) {
    return statusCodeHandler({ statusCode: 503 }, res);
  }

  let response;
  try {
    response = await axios.get(`${TOYHOUSE_BASE}/${encodeURIComponent(username)}`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0',
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'en-US,en;q=0.9',
        Cookie: process.env.TOYHOUSE_COOKIES,
      },
      timeout: config.httpTimeoutMs,
      validateStatus: () => true,
      responseType: 'text',
    });
  } catch (error) {
    console.warn('Toyhouse: error de red para', username, '-', error.code || error.message);
    return statusCodeHandler({ statusCode: 502 }, res);
  }

  if (response.status === 404) {
    return statusCodeHandler({ statusCode: 404 }, res);
  }

  if (response.status !== 200) {
    console.warn('Toyhouse: estado inesperado', response.status, 'para', username);
    return statusCodeHandler({ statusCode: 502 }, res);
  }

  const $ = cheerio.load(response.data);
  // .user-profile existe en todo perfil, aunque no tenga personajes ni comentarios
  if ($(".user-profile").length === 0) {
    console.warn('Toyhouse: HTML sin .user-profile para', username);
    return statusCodeHandler({ statusCode: 502 }, res);
  }

  const name = $(".display-user > a > .display-user-username").first().text().trim() || username;
  const avatarUrl = $(".display-user-avatar").first().attr("src")
    || `https://f2.toyhou.se/file/f2-toyhou-se/users/${name}?${Date.now()}`;
  const avatarVersion = avatarUrl.split("?")[1];

  const profileEl = $(".profile-section.profile-content-section.user-content").first();
  const profileContent = profileEl.length ? innerText($, profileEl) : null;
  const profileContentHTML = profileEl.length ? profileEl.html() : null;

  const characters = $(".gallery-thumb.character-thumb").toArray()
    .filter((element) => $(element).find(".thumb-image a").first().attr("href"))
    .map((element) => {
    const $el = $(element);
    const name = $el.find(".thumb-character-name a").first().text().replace(/\s+/g, " ").trim();
    const url = new URL($el.find(".thumb-image a").first().attr("href"), TOYHOUSE_BASE).href;
    const id = url.split("/")[3].split(".")[0];
    const img = $el.find(".thumb-image img").first().attr("src")
        || `https://f2.toyhou.se/file/f2-toyhou-se/characters/${id}?${Date.now()}`;
    const favorites = Number(
        $el.find(".thumb-character-stat.favorites span.th-favorite-count").first().text().trim()
    ) || 0;
    const images = Number(
        $el.find(".thumb-character-stat.images").first().text().trim()
    ) || 0;
    return {
      name,
      url,
      id,
      imageUrl: img,
      favoritesCount: favorites,
      imagesCount: images,
    };
  });

  // Función recursiva para procesar comentarios y sus respuestas
  const comments = $(".comment.forum-post")
    .toArray()
    .filter((element) => $(element).parents(".comment-replies").length === 0)
    .map((element) => parseComment($, element));

  const bulletin = parseBulletin($);

  data = {
    id: username,
    name,
    avatarUrl,
    avatarVersion,
    profileContent,
    profileContentHTML,
    latestCharacters: characters,
    latestComments: comments,
    latestBulletin: bulletin,
  };

  await userCache.set(username, data);

  return responseHandler(req.headers.accept, res, data, "user");
});

module.exports = router;
