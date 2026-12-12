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

    data = data.data;

    //Fow every owner, format the data
    data = data.map(repo => {
        repo = betterGithubRepositoriesData(repo);
        return repo;
    });

    return responseHandler(req.headers.accept, res, {repositories: data}, "repositories");

});

module.exports = router;
