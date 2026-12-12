const { Router } = require("express");
const router = Router();

const { octokit, toGithubError } = require('../../../../utils/github/client');
const { betterGithubRepositoriesData, betterGithubProfileData } = require('../../../../utils/github/utils');

const { Cache } = require('../../../../utils/cache');
const RateLimit = require('../../../../utils/rate-limit');
const { statusCodeHandler } = require('../../../../utils/status-code-handler');
const { responseHandler } = require('../../../../utils/utils');

const repositoryCache = new Cache("github-repositories", 0, 60 * 60 * 6);
const repositoryLanguagesCache = new Cache(
  "github-repositories-languages",
  0,
  60 * 60 * 1
);
const repositoryTopicsCache = new Cache(
  "github-repositories-topics",
  0,
  60 * 60 * 1
);
const repositoryContributorsCache = new Cache(
  "github-repositories-contributors",
  0,
  60 * 60 * 1
);
const repositoryForksCache = new Cache(
  "github-repositories-forks",
  0,
  60 * 60 * 1
);
const repositoryStarsCache = new Cache(
  "github-repositories-stars",
  0,
  60 * 60 * 1
);
const repositoryWatchersCache = new Cache(
  "github-repositories-watchers",
  0,
  60 * 60 * 1
);

const limit = RateLimit(15, 50, 'v2-github-repositories');

router.get("/:username/:repository", limit, async (req, res) => {
  let { username, repository } = req.params;
  username = username.toLowerCase();
  repository = repository.toLowerCase();
  let data = await repositoryCache.get(username + "/" + repository);
  if (!data) {
    try {
      const details = await octokit.repos.get({ owner: username, repo: repository });
      //If the response is 200, add the user to the cache
      await repositoryCache.set(username + "/" + repository, { data: details.data });
      data = { data: details.data };
    } catch (e) {
      return statusCodeHandler({ statusCode: toGithubError(e, 18001) }, res);
    }
  }

  data = betterGithubRepositoriesData(data.data);

  return responseHandler(req.headers.accept, res, data, "repository");
});

router.get("/:username/:repository/languages", limit, async (req, res) => {
  let { username, repository } = req.params;
  username = username.toLowerCase();
  repository = repository.toLowerCase();
  let data = await repositoryLanguagesCache.get(username + "/" + repository);
  if (!data) {
    try {
      const details = await octokit.repos.listLanguages({ owner: username, repo: repository });
      //If the response is 200, add the user to the cache
      await repositoryLanguagesCache.set(
        username + "/" + repository,
        { data: details.data }
      );
      data = { data: details.data };
    } catch (e) {
      return statusCodeHandler({ statusCode: toGithubError(e, 18001) }, res);
    }
  }

  if (!data.data) return statusCodeHandler({ statusCode: 18001 }, res);

  return responseHandler(req.headers.accept, res, data.data, "languages");
});

router.get("/:username/:repository/topics", limit, async (req, res) => {
  let { username, repository } = req.params;
  username = username.toLowerCase();
  repository = repository.toLowerCase();
  let data = await repositoryTopicsCache.get(username + "/" + repository);
  if (!data) {
    try {
      const details = await octokit.repos.getAllTopics({ owner: username, repo: repository });
      //If the response is 200, add the user to the cache
      await repositoryTopicsCache.set(username + "/" + repository, { data: details.data });
      data = { data: details.data };
    } catch (e) {
      return statusCodeHandler({ statusCode: toGithubError(e, 18001) }, res);
    }
  }

  if (!data.data) return statusCodeHandler({ statusCode: 18001 }, res);

  return responseHandler(req.headers.accept, res, data.data, "topics");
});

router.get("/:username/:repository/contributors", limit, async (req, res) => {
  let { username, repository } = req.params;
  username = username.toLowerCase();
  repository = repository.toLowerCase();
  let data = await repositoryContributorsCache.get(username + "/" + repository);
  if (!data) {
    try {
      const details = await octokit.repos.listContributors({ owner: username, repo: repository });
      //If the response is 200, add the user to the cache
      await repositoryContributorsCache.set(
        username + "/" + repository,
        { data: details.data }
      );
      data = { data: details.data };
    } catch (e) {
      return statusCodeHandler({ statusCode: toGithubError(e, 18001) }, res);
    }
  }

  if (!data.data) return statusCodeHandler({ statusCode: 18001 }, res);

  data = data.data.map((user) => betterGithubProfileData(user));

  return responseHandler(req.headers.accept, res, data, "contributors");
});

router.get("/:username/:repository/forks", limit, async (req, res) => {
  let { username, repository } = req.params;
  username = username.toLowerCase();
  repository = repository.toLowerCase();
  let data = await repositoryForksCache.get(username + "/" + repository);
  if (!data) {
    try {
      const details = await octokit.repos.listForks({ owner: username, repo: repository });
      //If the response is 200, add the user to the cache
      await repositoryForksCache.set(username + "/" + repository, { data: details.data });
      data = { data: details.data };
    } catch (e) {
      return statusCodeHandler({ statusCode: toGithubError(e, 18001) }, res);
    }
  }

  if (!data.data) return statusCodeHandler({ statusCode: 18001 }, res);

  data = data.data.map((fork) => betterGithubRepositoriesData(fork));

  return responseHandler(req.headers.accept, res, data, "forks");
});

router.get("/:username/:repository/stars", limit, async (req, res) => {
  let { username, repository } = req.params;
  username = username.toLowerCase();
  repository = repository.toLowerCase();
  let data = await repositoryStarsCache.get(username + "/" + repository);
  if (!data) {
    try {
      const details = await octokit.activity.listStargazersForRepo({ owner: username, repo: repository });
      //If the response is 200, add the user to the cache
      await repositoryStarsCache.set(username + "/" + repository, { data: details.data });
      data = { data: details.data };
    } catch (e) {
      return statusCodeHandler({ statusCode: toGithubError(e, 18001) }, res);
    }
  }

  if (!data.data) return statusCodeHandler({ statusCode: 18001 }, res);

  data = data.data.map((user) => betterGithubProfileData(user));

  return responseHandler(req.headers.accept, res, data, "stars");
});

router.get("/:username/:repository/watchers", limit, async (req, res) => {
  let { username, repository } = req.params;
  username = username.toLowerCase();
  repository = repository.toLowerCase();
  let data = await repositoryWatchersCache.get(username + "/" + repository);
  if (!data) {
    try {
      const details = await octokit.activity.listWatchersForRepo({ owner: username, repo: repository });
      //If the response is 200, add the user to the cache
      await repositoryWatchersCache.set(
        username + "/" + repository,
        { data: details.data }
      );
      data = { data: details.data };
    } catch (e) {
      return statusCodeHandler({ statusCode: toGithubError(e, 18001) }, res);
    }
  }

  if (!data.data) return statusCodeHandler({ statusCode: 18001 }, res);

  data = data.data.map((user) => betterGithubProfileData(user));

  return responseHandler(req.headers.accept, res, data, "watchers");
});

module.exports = router;
