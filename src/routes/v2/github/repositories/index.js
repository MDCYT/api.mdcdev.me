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
const repositoryReleasesCache = new Cache(
  "github-repositories-releases",
  0,
  60 * 60 * 1
);
const repositoryCommitsCache = new Cache(
  "github-repositories-commits",
  0,
  60 * 60 * 1
);
const repositoryIssuesCache = new Cache(
  "github-repositories-issues",
  0,
  60 * 60 * 1
);
const repositoryPullsCache = new Cache(
  "github-repositories-pulls",
  0,
  60 * 60 * 1
);
const repositoryReadmeCache = new Cache(
  "github-repositories-readme",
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

const ISSUE_STATES = new Set(['open', 'closed', 'all']);

const parseListQuery = (query) => {
  const page = Number(query.page ?? 1);
  const perPage = Number(query.per_page ?? 30);
  if (!Number.isInteger(page) || page < 1) return null;
  if (!Number.isInteger(perPage) || perPage < 1 || perPage > 100) return null;
  return { page, perPage };
};

const mapRelease = (release) => ({
  id: release.id,
  tagName: release.tag_name,
  name: release.name,
  body: release.body,
  draft: release.draft,
  prerelease: release.prerelease,
  createdAt: release.created_at,
  publishedAt: release.published_at,
  url: release.html_url,
  author: release.author
    ? { login: release.author.login, avatarUrl: release.author.avatar_url }
    : null,
  assets: (release.assets || []).map((asset) => ({
    id: asset.id,
    name: asset.name,
    size: asset.size,
    downloadCount: asset.download_count,
    contentType: asset.content_type,
    url: asset.browser_download_url,
  })),
});

router.get("/:username/:repository/releases/latest", limit, async (req, res) => {
  let { username, repository } = req.params;
  username = username.toLowerCase();
  repository = repository.toLowerCase();
  const key = `${username}/${repository}:latest`;
  let data = await repositoryReleasesCache.get(key);
  if (!data) {
    try {
      const details = await octokit.repos.getLatestRelease({ owner: username, repo: repository });
      await repositoryReleasesCache.set(key, { data: details.data });
      data = { data: details.data };
    } catch (e) {
      return statusCodeHandler({ statusCode: toGithubError(e, 18001) }, res);
    }
  }

  return responseHandler(req.headers.accept, res, mapRelease(data.data), "release");
});

router.get("/:username/:repository/releases", limit, async (req, res) => {
  let { username, repository } = req.params;
  username = username.toLowerCase();
  repository = repository.toLowerCase();
  const params = parseListQuery(req.query);
  if (!params) {
    return statusCodeHandler({ statusCode: 400 }, res);
  }
  const key = `${username}/${repository}:${params.page}:${params.perPage}`;
  let data = await repositoryReleasesCache.get(key);
  if (!data) {
    try {
      const details = await octokit.repos.listReleases({ owner: username, repo: repository, per_page: params.perPage, page: params.page });
      await repositoryReleasesCache.set(key, { data: details.data });
      data = { data: details.data };
    } catch (e) {
      return statusCodeHandler({ statusCode: toGithubError(e, 18001) }, res);
    }
  }

  const releases = data.data.map((release) => mapRelease(release));

  return responseHandler(req.headers.accept, res, { releases }, "releases");
});

router.get("/:username/:repository/commits", limit, async (req, res) => {
  let { username, repository } = req.params;
  username = username.toLowerCase();
  repository = repository.toLowerCase();
  const params = parseListQuery(req.query);
  if (!params) {
    return statusCodeHandler({ statusCode: 400 }, res);
  }
  const { sha } = req.query;
  if (sha !== undefined && (typeof sha !== 'string' || sha.length < 1 || sha.length > 100)) {
    return statusCodeHandler({ statusCode: 400 }, res);
  }
  const key = `${username}/${repository}:${sha || ''}:${params.page}:${params.perPage}`;
  let data = await repositoryCommitsCache.get(key);
  if (!data) {
    try {
      const details = await octokit.repos.listCommits({ owner: username, repo: repository, sha, per_page: params.perPage, page: params.page });
      await repositoryCommitsCache.set(key, { data: details.data });
      data = { data: details.data };
    } catch (e) {
      return statusCodeHandler({ statusCode: toGithubError(e, 18001) }, res);
    }
  }

  // Deliberately no author/committer emails in the response
  const commits = data.data.map((commit) => ({
    sha: commit.sha,
    message: commit.commit?.message ?? null,
    url: commit.html_url,
    date: commit.commit?.author?.date ?? null,
    author: {
      name: commit.commit?.author?.name ?? null,
      login: commit.author?.login ?? null,
      avatarUrl: commit.author?.avatar_url ?? null,
    },
  }));

  return responseHandler(req.headers.accept, res, { commits }, "commits");
});

const mapIssueOrPullUser = (user) => (user
  ? { login: user.login, avatarUrl: user.avatar_url }
  : null);

router.get("/:username/:repository/issues", limit, async (req, res) => {
  let { username, repository } = req.params;
  username = username.toLowerCase();
  repository = repository.toLowerCase();
  const params = parseListQuery(req.query);
  const state = req.query.state ?? 'open';
  if (!params || !ISSUE_STATES.has(state)) {
    return statusCodeHandler({ statusCode: 400 }, res);
  }
  const key = `${username}/${repository}:${state}:${params.page}:${params.perPage}`;
  let data = await repositoryIssuesCache.get(key);
  if (!data) {
    try {
      const details = await octokit.issues.listForRepo({ owner: username, repo: repository, state, per_page: params.perPage, page: params.page });
      await repositoryIssuesCache.set(key, { data: details.data });
      data = { data: details.data };
    } catch (e) {
      return statusCodeHandler({ statusCode: toGithubError(e, 18001) }, res);
    }
  }

  // listForRepo returns pull requests too — exclude them
  const issues = data.data
    .filter((issue) => !issue.pull_request)
    .map((issue) => ({
      number: issue.number,
      title: issue.title,
      state: issue.state,
      url: issue.html_url,
      comments: issue.comments,
      labels: (issue.labels || []).map((label) => (typeof label === 'string' ? label : label.name)),
      author: mapIssueOrPullUser(issue.user),
      createdAt: issue.created_at,
      updatedAt: issue.updated_at,
      closedAt: issue.closed_at,
    }));

  return responseHandler(req.headers.accept, res, { issues }, "issues");
});

router.get("/:username/:repository/pulls", limit, async (req, res) => {
  let { username, repository } = req.params;
  username = username.toLowerCase();
  repository = repository.toLowerCase();
  const params = parseListQuery(req.query);
  const state = req.query.state ?? 'open';
  if (!params || !ISSUE_STATES.has(state)) {
    return statusCodeHandler({ statusCode: 400 }, res);
  }
  const key = `${username}/${repository}:${state}:${params.page}:${params.perPage}`;
  let data = await repositoryPullsCache.get(key);
  if (!data) {
    try {
      const details = await octokit.pulls.list({ owner: username, repo: repository, state, per_page: params.perPage, page: params.page });
      await repositoryPullsCache.set(key, { data: details.data });
      data = { data: details.data };
    } catch (e) {
      return statusCodeHandler({ statusCode: toGithubError(e, 18001) }, res);
    }
  }

  const pulls = data.data.map((pull) => ({
    number: pull.number,
    title: pull.title,
    state: pull.state,
    draft: pull.draft ?? false,
    merged: pull.merged_at != null,
    url: pull.html_url,
    author: mapIssueOrPullUser(pull.user),
    head: pull.head?.ref ?? null,
    base: pull.base?.ref ?? null,
    createdAt: pull.created_at,
    updatedAt: pull.updated_at,
    closedAt: pull.closed_at,
    mergedAt: pull.merged_at,
  }));

  return responseHandler(req.headers.accept, res, { pulls }, "pulls");
});

router.get("/:username/:repository/readme", limit, async (req, res) => {
  let { username, repository } = req.params;
  username = username.toLowerCase();
  repository = repository.toLowerCase();
  const key = `${username}/${repository}`;
  let data = await repositoryReadmeCache.get(key);
  if (!data) {
    try {
      const details = await octokit.repos.getReadme({ owner: username, repo: repository });
      await repositoryReadmeCache.set(key, { data: details.data });
      data = { data: details.data };
    } catch (e) {
      return statusCodeHandler({ statusCode: toGithubError(e, 18001) }, res);
    }
  }

  const readme = {
    name: data.data.name,
    path: data.data.path,
    url: data.data.html_url,
    downloadUrl: data.data.download_url,
    content: data.data.content
      ? Buffer.from(data.data.content, data.data.encoding === 'base64' ? 'base64' : 'utf8').toString('utf8')
      : null,
  };

  return responseHandler(req.headers.accept, res, readme, "readme");
});

module.exports = router;
