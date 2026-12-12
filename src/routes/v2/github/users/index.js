const { Router } = require('express');
const router = Router();

const { octokit, toGithubError } = require('../../../../utils/github/client');
const { betterGithubProfileData, betterGithubRepositoriesData, betterGithubGistsData, betterGithubCommentData } = require('../../../../utils/github/utils');

const { Cache } = require('../../../../utils/cache');
const RateLimit = require('../../../../utils/rate-limit');
const { statusCodeHandler } = require('../../../../utils/status-code-handler');
const { responseHandler } = require('../../../../utils/utils');

const userCache = new Cache("github-users", 0, 60 * 60 * 24 * 1.5)
const userFollowersCache = new Cache("github-users-followers", 0, 60 * 60 * 6)
const userFollowingCache = new Cache("github-users-following", 0, 60 * 60 * 6)
const userRepositoriesCache = new Cache("github-users-repositories", 0, 60 * 60 * 6)
const userGistsCache = new Cache("github-users-gists", 0, 60 * 60 * 6)
const userEventsCache = new Cache("github-users-events", 0, 60 * 60 * 6)
const userOrganizationsCache = new Cache("github-users-organizations", 0, 60 * 60 * 6)
const userStarsCache = new Cache("github-users-stars", 0, 60 * 60 * 6)
const userWatchedCache = new Cache("github-users-watched", 0, 60 * 60 * 6)
const userContributionsCache = new Cache("github-users-contributions", 0, 60 * 60 * 1)

const limit = RateLimit(15, 50, 'v2-github-users');

//Fetch a user profile, used to enrich followers/following/events/orgs lists
async function getUserDetails(username) {
    let details = await userCache.get(username);
    if (!details) {
        try {
            const response = await octokit.rest.users.getByUsername({ username });
            await userCache.set(username, { data: response.data });
            details = response.data;
        } catch {
            return undefined;
        }
    } else {
        details = details.data;
    }
    return details;
}

router.get('/:username', limit, async (req, res) => {
    let { username } = req.params;
    username = username.toLowerCase()
    let data = await userCache.get(username);
    if (!data) {
        try {
            const details = await octokit.rest.users.getByUsername({username});
            //If the response is 200, add the user to the cache
            await userCache.set(username, { data: details.data });
            data = { data: details.data };
        } catch (e) {
            return statusCodeHandler({ statusCode: toGithubError(e, 16001) }, res);
        }
    }

    data = betterGithubProfileData(data.data);

    return responseHandler(req.headers.accept, res, data, "user");

});

router.get('/:username/avatar{:ext}', limit, async (req, res) => {
    let { username } = req.params;
    username = username.toLowerCase()
    let data = await userCache.get(username);
    if (!data) {
        try {
            const details = await octokit.rest.users.getByUsername({username});
            //If the response is 200, add the user to the cache
            await userCache.set(username, { data: details.data });
            data = { data: details.data };
        } catch (e) {
            return statusCodeHandler({ statusCode: toGithubError(e, 16001) }, res);
        }
    }

    let avatar = data.data.avatar_url;

    res.redirect(avatar);

});

router.get('/:username/followers', limit, async (req, res) => {
    let { username } = req.params;
    username = username.toLowerCase()
    let data = await userFollowersCache.get(username);
    if (!data) {
        try {
            const details = await octokit.rest.users.listFollowersForUser({username});
            //If the response is 200, add the user to the cache
            await userFollowersCache.set(username, { data: details.data });
            data = { data: details.data };
        } catch (e) {
            return statusCodeHandler({ statusCode: toGithubError(e, 16001) }, res);
        }
    }

    data = data.data;

    // Check if the user is in the cache, if not, make a octokit request
    data = await Promise.all(data.map(async user => {
        const details = await getUserDetails(user.login);

        // Wait 100 ms and return the details
        await new Promise(resolve => setTimeout(resolve, 100));

        // If the enrichment failed (deleted user, rate limit) keep the raw item
        return details ? betterGithubProfileData(details) : user;

    }));

    return responseHandler(req.headers.accept, res, {users: data}, "users");

});

router.get('/:username/following', limit, async (req, res) => {
    let { username } = req.params;
    username = username.toLowerCase()
    let data = await userFollowingCache.get(username);
    if (!data) {
        try {
            const details = await octokit.rest.users.listFollowingForUser({username});
            //If the response is 200, add the user to the cache
            await userFollowingCache.set(username, { data: details.data });
            data = { data: details.data };
        } catch (e) {
            return statusCodeHandler({ statusCode: toGithubError(e, 16001) }, res);
        }
    }

    data = data.data;

    // Check if the user is in the cache, if not, make a octokit request
    data = await Promise.all(data.map(async user => {
        const details = await getUserDetails(user.login);

        // Wait 100 ms and return the details
        await new Promise(resolve => setTimeout(resolve, 100));

        // If the enrichment failed (deleted user, rate limit) keep the raw item
        return details ? betterGithubProfileData(details) : user;

    }));

    return responseHandler(req.headers.accept, res, {users: data}, "users");

});

const REPO_TYPES = new Set(['owner', 'all', 'member']);
const REPO_SORTS = new Set(['created', 'updated', 'pushed', 'full_name']);
const REPO_DIRECTIONS = new Set(['asc', 'desc']);
const CONTRIBUTION_LEVELS = { NONE: 0, FIRST_QUARTILE: 1, SECOND_QUARTILE: 2, THIRD_QUARTILE: 3, FOURTH_QUARTILE: 4 };

const parseReposQuery = (query) => {
    const type = query.type ?? 'owner';
    // Mismo orden por defecto que GitHub (y que la ruta original): full_name asc
    const sort = query.sort ?? 'full_name';
    const direction = query.direction;
    const page = Number(query.page ?? 1);
    const perPage = Number(query.per_page ?? 30);
    if (!REPO_TYPES.has(type) || !REPO_SORTS.has(sort) || (direction !== undefined && !REPO_DIRECTIONS.has(direction))) return null;
    if (!Number.isInteger(page) || page < 1) return null;
    if (!Number.isInteger(perPage) || perPage < 1 || perPage > 100) return null;
    return { type, sort, direction, page, perPage };
};

// Registered before the /repos|repositories/ regex route so both aliases get the paginated shape
router.get(['/:username/repos', '/:username/repositories'], limit, async (req, res) => {
    let { username } = req.params;
    username = username.toLowerCase()
    const params = parseReposQuery(req.query);
    if (!params) {
        return statusCodeHandler({ statusCode: 400 }, res);
    }
    const key = `${username}:${params.type}:${params.sort}:${params.direction ?? 'default'}:${params.page}:${params.perPage}`;
    let data = await userRepositoriesCache.get(key);
    if (!data) {
        try {
            const details = await octokit.rest.repos.listForUser({ username, type: params.type, sort: params.sort, direction: params.direction, per_page: params.perPage, page: params.page });
            await userRepositoriesCache.set(key, { data: details.data }, 60 * 60);
            data = { data: details.data };
        } catch (e) {
            return statusCodeHandler({ statusCode: toGithubError(e, 16001) }, res);
        }
    }

    const repositories = data.data.map(repo => betterGithubRepositoriesData(repo));

    return responseHandler(req.headers.accept, res, { username, page: params.page, perPage: params.perPage, repositories }, "repositories");

});

router.get('/:username/contributions', limit, async (req, res) => {
    let { username } = req.params;
    username = username.toLowerCase()

    let year = null;
    if (req.query.year !== undefined) {
        const y = Number(req.query.year);
        if (!Number.isInteger(y) || y < 2008 || y > new Date().getFullYear()) {
            return statusCodeHandler({ statusCode: 400 }, res);
        }
        year = y;
    }

    if (!process.env.GITHUB_TOKEN) {
        return statusCodeHandler({ statusCode: 503 }, res);
    }

    const key = `${username}:${year ?? 'latest'}`;
    let data = await userContributionsCache.get(key);
    if (!data) {
        try {
            const variables = { login: username };
            if (year !== null) {
                variables.from = `${year}-01-01T00:00:00Z`;
                variables.to = `${year}-12-31T23:59:59Z`;
            }
            const result = await octokit.graphql(
                `query($login: String!${year !== null ? ', $from: DateTime!, $to: DateTime!' : ''}) {
                    user(login: $login) {
                        contributionsCollection${year !== null ? '(from: $from, to: $to)' : ''} {
                            contributionCalendar {
                                totalContributions
                                weeks { contributionDays { date contributionCount color contributionLevel } }
                            }
                        }
                    }
                }`,
                variables
            );
            if (!result.user) {
                return statusCodeHandler({ statusCode: 16001 }, res);
            }
            const calendar = result.user.contributionsCollection.contributionCalendar;
            const days = calendar.weeks.flatMap(week => week.contributionDays).map(day => ({
                date: day.date,
                count: day.contributionCount,
                level: CONTRIBUTION_LEVELS[day.contributionLevel] ?? 0,
                color: day.color,
            }));
            data = { data: { total: calendar.totalContributions, days } };
            await userContributionsCache.set(key, data);
        } catch (e) {
            if (e?.errors?.some(err => err.type === 'NOT_FOUND')) {
                return statusCodeHandler({ statusCode: 16001 }, res);
            }
            return statusCodeHandler({ statusCode: toGithubError(e, 16001) }, res);
        }
    }

    return responseHandler(req.headers.accept, res, { username, year, total: data.data.total, days: data.data.days }, "contributions");

});

router.get(/\/(.*?)(?:\/repos|\/repositories)/, limit, async (req, res) => {
    let username = req.params[0];
    username = username.toLowerCase()
    let data = await userRepositoriesCache.get(username);
    if (!data) {
        try {
            const details = await octokit.rest.repos.listForUser({username});
            //If the response is 200, add the user to the cache
            await userRepositoriesCache.set(username, { data: details.data });
            data = { data: details.data };
        } catch (e) {
            return statusCodeHandler({ statusCode: toGithubError(e, 16001) }, res);
        }
    }

    data = data.data;

    //Fow every owner, format the data
    data = data.map(repo => {
        repo = betterGithubRepositoriesData(repo);
        return repo;
    });

    return responseHandler(req.headers.accept, res, {repositories: data}, "repositories");

});

router.get('/:username/gists', limit, async (req, res) => {
    let { username } = req.params;
    username = username.toLowerCase()
    let data = await userGistsCache.get(username);
    if (!data) {
        try {
            const details = await octokit.rest.gists.listForUser({username});
            //If the response is 200, add the user to the cache
            await userGistsCache.set(username, { data: details.data });
            data = { data: details.data };
        } catch (e) {
            return statusCodeHandler({ statusCode: toGithubError(e, 16001) }, res);
        }
    }

    data = data.data;

    data = data.map(gist => {
        gist = betterGithubGistsData(gist);
        return gist;
    });

    return responseHandler(req.headers.accept, res, {gists: data}, "gists");

});

router.get('/:username/events', limit, async (req, res) => {
    let { username } = req.params;
    username = username.toLowerCase()
    let data = await userEventsCache.get(username);
    if (!data) {
        try {
            const details = await octokit.rest.activity.listEventsForAuthenticatedUser({username});
            //If the response is 200, add the user to the cache
            await userEventsCache.set(username, { data: details.data });
            data = { data: details.data };
        } catch (e) {
            return statusCodeHandler({ statusCode: toGithubError(e, 16001) }, res);
        }
    }

    data = data.data;

    // loop every event, format the data
    data = await Promise.all(data.map(async event => {
        if (event.repo) {
            let repo = event.repo.name;
            let owner = event.repo.name.split("/")[0];
            const details = await getUserDetails(owner);
            if (details) {
                event.repo = betterGithubProfileData(details);
                event.repo.name = repo;
            }
        }

        if (event.actor) {
            let actor = event.actor.login;
            const details = await getUserDetails(actor);
            if (details) {
                event.actor = betterGithubProfileData(details);
            }
        }

        if (event.payload && event.payload.comment) {
            event.payload.comment = betterGithubCommentData(event.payload.comment);
        }

        return event;
    }));
    return responseHandler(req.headers.accept, res, {events: data}, "events");

});

router.get(/\/(.*?)(?:\/orgs|\/organizations)/, limit, async (req, res) => {

    let username = req.params[0];
    username = username.toLowerCase()
    let data = await userOrganizationsCache.get(username);

    if (!data) {
        try {
            const details = await octokit.rest.orgs.listForUser({username});
            //If the response is 200, add the user to the cache
            await userOrganizationsCache.set(username, { data: details.data });
            data = { data: details.data };
        } catch (e) {
            return statusCodeHandler({ statusCode: toGithubError(e, 16001) }, res);
        }
    }

    data = data.data;

    // loop every event, format the data
    data = await Promise.all(data.map(async org => {
        const details = await getUserDetails(org.login);

        // If the enrichment failed (deleted org, rate limit) keep the raw item
        return details ? betterGithubProfileData(details) : org;
    }));

    return responseHandler(req.headers.accept, res, {organizations: data}, "organizations");
});

router.get('/:username/stars', limit, async (req, res) => {
    let { username } = req.params;
    username = username.toLowerCase()
    let data = await userStarsCache.get(username);
    if (!data) {
        try {
            const details = await octokit.rest.activity.listReposStarredByUser({username});
            //If the response is 200, add the user to the cache
            await userStarsCache.set(username, { data: details.data });
            data = { data: details.data };
        } catch (e) {
            return statusCodeHandler({ statusCode: toGithubError(e, 16001) }, res);
        }
    }

    data = data.data;

    //Fow every owner, format the data
    data = data.map(repo => {
        repo = betterGithubRepositoriesData(repo);
        return repo;
    });

    return responseHandler(req.headers.accept, res, {repositories: data}, "repositories");

});

router.get('/:username/watched', limit, async (req, res) => {
    let { username } = req.params;
    username = username.toLowerCase()
    let data = await userWatchedCache.get(username);
    if (!data) {
        try {
            const details = await octokit.rest.activity.listReposWatchedByUser({username});
            //If the response is 200, add the user to the cache
            await userWatchedCache.set(username, { data: details.data });
            data = { data: details.data };
        } catch (e) {
            return statusCodeHandler({ statusCode: toGithubError(e, 16001) }, res);
        }
    }

    // GitHub can answer 204 with an empty body instead of []
    data = Array.isArray(data.data) ? data.data : [];

    //Fow every owner, format the data
    data = data.map(repo => {
        repo = betterGithubRepositoriesData(repo);
        return repo;
    });

    return responseHandler(req.headers.accept, res, {repositories: data}, "repositories");

});

module.exports = router;
