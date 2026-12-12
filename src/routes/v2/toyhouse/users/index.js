const { Router } = require("express");
const router = Router();

const { Cache } = require('../../../../utils/cache');
const RateLimit = require('../../../../utils/rate-limit');
const { statusCodeHandler } = require('../../../../utils/status-code-handler');
const { responseHandler } = require('../../../../utils/utils');
const { fetchToyhousePage } = require('../../../../utils/toyhouse/client');
const {
    innerText,
    parseTime,
    parseComments,
    parseBulletin,
    parseBulletins,
    parseCharacterThumbs,
    parseGalleryItems,
    parsePagination,
} = require('../../../../utils/toyhouse/parsers');
const { parsePageQuery, toyhouseRoute } = require('../../../../utils/toyhouse/route');

const userCache = new Cache("toyhouse-users", 0, 60 * 60 * 24 * 1.5);
const charactersCache = new Cache("toyhouse-users-characters", 0, 60 * 60 * 6);
const favoritesCache = new Cache("toyhouse-users-favorites", 0, 60 * 60 * 6);
const statsCache = new Cache("toyhouse-users-stats", 0, 60 * 60 * 6);
const artCache = new Cache("toyhouse-users-art", 0, 60 * 60 * 6);
const worldsCache = new Cache("toyhouse-users-worlds", 0, 60 * 60 * 6);
const commentsCache = new Cache("toyhouse-users-comments", 0, 60 * 60 * 6);
const bulletinsCache = new Cache("toyhouse-users-bulletins", 0, 60 * 60 * 6);

const limit = RateLimit(15, 50, 'v2-toyhouse-users');
const charactersLimit = RateLimit(15, 50, 'v2-toyhouse-users-characters');
const favoritesLimit = RateLimit(15, 50, 'v2-toyhouse-users-favorites');
const statsLimit = RateLimit(15, 50, 'v2-toyhouse-users-stats');
const artLimit = RateLimit(15, 50, 'v2-toyhouse-users-art');
const worldsLimit = RateLimit(15, 50, 'v2-toyhouse-users-worlds');
const commentsLimit = RateLimit(15, 50, 'v2-toyhouse-users-comments');
const bulletinsLimit = RateLimit(15, 50, 'v2-toyhouse-users-bulletins');

const USERNAME_RE = /^[A-Za-z0-9_.-]{1,40}$/;
const FOLDER_RE = /^[A-Za-z0-9]{1,20}$/;

// Las subpáginas de usuario no tienen .user-profile; .display-user está en todas
const USER_SUBPAGE_MARKER = '.display-user';

const validUserParams = (req, { paginated = true } = {}) => {
    const username = req.params.username.toLowerCase();
    if (!USERNAME_RE.test(username)) return null;
    if (!paginated) return { username };
    const page = parsePageQuery(req.query.page);
    if (page === null) return null;
    return { username, page };
};

router.get("/:username/characters", charactersLimit, toyhouseRoute({
    cache: charactersCache,
    root: "characters",
    validate: (req) => {
        const params = validUserParams(req);
        if (params === null) return null;
        const { folder } = req.query;
        if (folder !== undefined && !FOLDER_RE.test(folder)) return null;
        params.folder = folder;
        return params;
    },
    key: ({ username, folder, page }) => `${username}:${folder || ''}:${page}`,
    load: async ({ username, folder, page }) => {
        const path = `/${encodeURIComponent(username)}/characters${folder ? `/folder:${folder}` : ''}`;
        const { $ } = await fetchToyhousePage(path, { page }, { marker: USER_SUBPAGE_MARKER });

        const folders = $(".characters-gallery-folder-description").toArray()
            .map((el) => {
                const $el = $(el);
                const a = $el.find("h4 a, a").first();
                const href = a.attr("href");
                const id = ($el.attr("id") || "").replace("folder-", "");
                const name = a.text().replace(/\s+/g, " ").trim();
                if (!name) return null;
                return {
                    id: id || null,
                    name,
                    url: href ? new URL(href, "https://toyhou.se").href : undefined,
                };
            })
            .filter(Boolean);

        return {
            username,
            page,
            totalPages: parsePagination($),
            folders,
            characters: parseCharacterThumbs($),
        };
    },
}));

router.get("/:username/favorites", favoritesLimit, toyhouseRoute({
    cache: favoritesCache,
    root: "favorites",
    validate: validUserParams,
    key: ({ username, page }) => `${username}:${page}`,
    load: async ({ username, page }) => {
        const { $ } = await fetchToyhousePage(`/${encodeURIComponent(username)}/favorites`, { page }, { marker: USER_SUBPAGE_MARKER });
        return {
            username,
            page,
            totalPages: parsePagination($),
            characters: parseCharacterThumbs($),
        };
    },
}));

router.get("/:username/stats", statsLimit, toyhouseRoute({
    cache: statsCache,
    root: "stats",
    validate: (req) => validUserParams(req, { paginated: false }),
    key: ({ username }) => username,
    load: async ({ username }) => {
        const { $ } = await fetchToyhousePage(`/${encodeURIComponent(username)}/stats`, {}, { marker: USER_SUBPAGE_MARKER });
        const statsScope = $(".stats-content").length ? ".stats-content" : ".content-main";
        const stats = $(`${statsScope} dl.fields dt`).toArray()
            .map((dt) => {
                const $dt = $(dt);
                const dd = $dt.next("dd");
                const abbr = dd.find("abbr").first();
                return {
                    label: $dt.text().trim(),
                    value: dd.text().replace(/\s+/g, " ").trim(),
                    date: abbr.length ? parseTime(abbr).toISOString() : null,
                };
            })
            .filter((s) => s.label);
        return { username, stats };
    },
}));

router.get("/:username/art", artLimit, toyhouseRoute({
    cache: artCache,
    root: "art",
    validate: validUserParams,
    key: ({ username, page }) => `${username}:${page}`,
    load: async ({ username, page }) => {
        const { $ } = await fetchToyhousePage(`/${encodeURIComponent(username)}/art`, { page }, { marker: USER_SUBPAGE_MARKER });
        return {
            username,
            page,
            totalPages: parsePagination($),
            images: parseGalleryItems($),
        };
    },
}));

router.get("/:username/worlds", worldsLimit, toyhouseRoute({
    cache: worldsCache,
    root: "worlds",
    validate: (req) => validUserParams(req, { paginated: false }),
    key: ({ username }) => username,
    load: async ({ username }) => {
        const { $ } = await fetchToyhousePage(`/${encodeURIComponent(username)}/worlds`, {}, { marker: USER_SUBPAGE_MARKER });
        const worlds = $(".content-main li.gallery-item").toArray()
            .map((el) => {
                const $el = $(el);
                const a = $el.find("a.group-thumb").first();
                const href = a.attr("href");
                if (!href) return null;
                const url = new URL(href, "https://toyhou.se").href;
                const lastSegment = url.split("/").pop() || "";
                return {
                    id: (lastSegment.match(/^\d+/) || [null])[0],
                    name: $el.find(".group-name").first().text().replace(/\s+/g, " ").trim(),
                    url,
                    imageUrl: a.find("img").first().attr("src") || null,
                    rank: $el.find(".group-rank").first().text().replace(/\s+/g, " ").trim() || null,
                };
            })
            .filter(Boolean);
        return { username, worlds };
    },
}));

router.get("/:username/comments", commentsLimit, toyhouseRoute({
    cache: commentsCache,
    root: "comments",
    validate: validUserParams,
    key: ({ username, page }) => `${username}:${page}`,
    load: async ({ username, page }) => {
        const { $ } = await fetchToyhousePage(`/${encodeURIComponent(username)}/comments`, { page }, { marker: USER_SUBPAGE_MARKER });
        return {
            username,
            page,
            totalPages: parsePagination($),
            comments: parseComments($),
        };
    },
}));

router.get("/:username/bulletins", bulletinsLimit, toyhouseRoute({
    cache: bulletinsCache,
    root: "bulletins",
    validate: validUserParams,
    key: ({ username, page }) => `${username}:${page}`,
    load: async ({ username, page }) => {
        const { $ } = await fetchToyhousePage(`/${encodeURIComponent(username)}/bulletins`, { page }, { marker: USER_SUBPAGE_MARKER });
        return {
            username,
            page,
            totalPages: parsePagination($),
            bulletins: parseBulletins($),
        };
    },
}));

router.get("/:username", limit, async (req, res) => {
  let { username } = req.params;
  username = username.toLowerCase();

  let data = await userCache.get(username);

  if (data) {
    return responseHandler(req.headers.accept, res, data, "user");
  }

  let $;
  try {
    ({ $ } = await fetchToyhousePage(`/${encodeURIComponent(username)}`, {}, { marker: '.user-profile' }));
  } catch (err) {
    return statusCodeHandler({ statusCode: err.statusCode || 502 }, res);
  }

  const name = $(".display-user > a > .display-user-username").first().text().trim() || username;
  const avatarUrl = $(".display-user-avatar").first().attr("src")
    || `https://f2.toyhou.se/file/f2-toyhou-se/users/${name}?${Date.now()}`;
  const avatarVersion = avatarUrl.split("?")[1];

  const profileEl = $(".profile-section.profile-content-section.user-content").first();
  const profileContent = profileEl.length ? innerText($, profileEl) : null;
  const profileContentHTML = profileEl.length ? profileEl.html() : null;

  const characters = parseCharacterThumbs($);

  const comments = parseComments($);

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
