const { L, errors, pathParam, queryParam, ok } = require('../helpers');

const TAG = 'GitHub';
const USERNAME = pathParam('username', 'GitHub username (login).', 'Nombre de usuario (login) de GitHub.');
const REPOSITORY = pathParam('repository', 'Repository name.', 'Nombre del repositorio.');
const GH_ERRORS = errors([[404, 'User or repository not found (codes 16001/18001).', 'Usuario o repositorio no encontrado (códigos 16001/18001).'], [502, 'GitHub API error (rate limit: code 10007).', 'Error de la API de GitHub (límite: código 10007).']]);
const PAGE = { $ref: '#/components/parameters/Page' };
const PER_PAGE = { $ref: '#/components/parameters/PerPage' };

const redirectResp = { description: L('Redirect to the CDN image.', 'Redirección a la imagen CDN.'), content: { 'text/plain': { schema: { type: 'string' } } } };

module.exports = {
  '/v2/github/users/{username}': {
    get: {
      operationId: 'getGithubUser', tags: [TAG],
      summary: L('User profile', 'Perfil de usuario'),
      description: L('Returns an enriched GitHub user profile. Data is refreshed periodically.', 'Devuelve el perfil enriquecido de un usuario de GitHub. Los datos se actualizan periódicamente.'),
      parameters: [USERNAME],
      responses: { 200: ok('User profile.', 'Perfil de usuario.'), ...GH_ERRORS },
      'x-sample': { path: '/v2/github/users/mdcyt' },
    },
  },
  '/v2/github/users/{username}/avatar': {
    get: {
      operationId: 'getGithubUserAvatar', tags: [TAG],
      summary: L('User avatar', 'Avatar de usuario'),
      description: L('302 redirect to the user avatar URL. An optional `.{ext}` suffix is accepted.', 'Redirección 302 a la URL del avatar. Se acepta un sufijo `.{ext}` opcional.'),
      parameters: [USERNAME],
      responses: { 302: redirectResp, ...GH_ERRORS },
    },
  },
  '/v2/github/users/{username}/followers': {
    get: {
      operationId: 'getGithubUserFollowers', tags: [TAG],
      summary: L('User followers', 'Seguidores del usuario'),
      description: L('Returns { users: [...] } with each follower enriched to a full profile. Data is refreshed periodically.', 'Devuelve { users: [...] } con cada seguidor enriquecido a perfil completo. Los datos se actualizan periódicamente.'),
      parameters: [USERNAME],
      responses: { 200: ok('Followers list.', 'Lista de seguidores.'), ...GH_ERRORS },
      'x-sample': { path: '/v2/github/users/mdcyt/followers' },
    },
  },
  '/v2/github/users/{username}/following': {
    get: {
      operationId: 'getGithubUserFollowing', tags: [TAG],
      summary: L('User following', 'Seguidos del usuario'),
      description: L('Returns { users: [...] } of accounts the user follows, enriched to full profiles. Data is refreshed periodically.', 'Devuelve { users: [...] } de cuentas que el usuario sigue, enriquecidas a perfiles completos. Los datos se actualizan periódicamente.'),
      parameters: [USERNAME],
      responses: { 200: ok('Following list.', 'Lista de seguidos.'), ...GH_ERRORS },
      'x-sample': { path: '/v2/github/users/mdcyt/following' },
    },
  },
  '/v2/github/users/{username}/repos': {
    get: {
      operationId: 'getGithubUserRepos', tags: [TAG],
      summary: L('User repositories (paginated)', 'Repositorios del usuario (paginado)'),
      description: L('Returns { username, page, perPage, repositories: [...] }. Data is refreshed at most every 1 h.', 'Devuelve { username, page, perPage, repositories: [...] }. Los datos se actualizan como máximo cada 1 h.'),
      parameters: [USERNAME,
        queryParam('type', 'Repository affiliation filter.', 'Filtro de afiliación del repositorio.', { enum: ['owner', 'all', 'member'], default: 'owner' }),
        queryParam('sort', 'Sort field.', 'Campo de ordenación.', { enum: ['created', 'updated', 'pushed', 'full_name'], default: 'updated' }),
        queryParam('direction', 'Sort direction.', 'Dirección de ordenación.', { enum: ['asc', 'desc'], default: 'desc' }),
        PAGE, PER_PAGE],
      responses: { 200: ok('Paginated repositories.', 'Repositorios paginados.'), ...errors([[400, 'Invalid query parameter value.', 'Valor de parámetro inválido.']]), ...GH_ERRORS },
      'x-sample': { path: '/v2/github/users/mdcyt/repos?per_page=3' },
    },
  },
  '/v2/github/users/{username}/repositories': {
    get: {
      operationId: 'getGithubUserRepositories', tags: [TAG],
      summary: L('User repositories (alias)', 'Repositorios del usuario (alias)'),
      description: L('Alias of GET /v2/github/users/{username}/repos — same paginated shape. A legacy regex route also serves `<anything>/repos|repositories` under /v2/github/users.', 'Alias de GET /v2/github/users/{username}/repos — mismo formato paginado. Una ruta regex legacy también sirve `<cualquier>/repos|repositories` bajo /v2/github/users.'),
      parameters: [USERNAME, PAGE, PER_PAGE],
      responses: { 200: ok('Paginated repositories.', 'Repositorios paginados.'), ...GH_ERRORS },
      'x-sample': { path: '/v2/github/users/mdcyt/repositories' },
    },
  },
  '/v2/github/users/{username}/contributions': {
    get: {
      operationId: 'getGithubUserContributions', tags: [TAG],
      summary: L('Contribution calendar', 'Calendario de contribuciones'),
      description: L('Returns { username, year, total, days: [{ date, count, level, color }] } via the GitHub GraphQL API. Data is refreshed at most every 1 h.', 'Devuelve { username, year, total, days: [{ date, count, level, color }] } vía la API GraphQL de GitHub. Los datos se actualizan como máximo cada 1 h.'),
      parameters: [USERNAME, queryParam('year', 'Calendar year (2008..current); omit for the last 12 months.', 'Año del calendario (2008..actual); omite para los últimos 12 meses.', { type: 'integer', minimum: 2008 })],
      responses: {
        200: ok('Contribution calendar.', 'Calendario de contribuciones.'),
        ...errors([[400, 'Invalid year.', 'Año inválido.'], [404, 'User not found (code 16001).', 'Usuario no encontrado (código 16001).'], [503, 'Service temporarily unavailable.', 'Servicio no disponible temporalmente.'], [502, 'GitHub API error.', 'Error de la API de GitHub.']]),
      },
      'x-sample': { path: '/v2/github/users/mdcyt/contributions' },
    },
  },
  '/v2/github/users/{username}/gists': {
    get: {
      operationId: 'getGithubUserGists', tags: [TAG],
      summary: L('User gists', 'Gists del usuario'),
      description: L('Returns { gists: [...] } with simplified gist objects. Data is refreshed periodically.', 'Devuelve { gists: [...] } con objetos gist simplificados. Los datos se actualizan periódicamente.'),
      parameters: [USERNAME],
      responses: { 200: ok('Gists list.', 'Lista de gists.'), ...GH_ERRORS },
      'x-sample': { path: '/v2/github/users/mdcyt/gists' },
    },
  },
  '/v2/github/users/{username}/events': {
    get: {
      operationId: 'getGithubUserEvents', tags: [TAG],
      summary: L('User public events', 'Eventos públicos del usuario'),
      description: L('Returns { events: [...] } of public activity. Data is refreshed periodically.', 'Devuelve { events: [...] } de actividad pública. Los datos se actualizan periódicamente.'),
      parameters: [USERNAME],
      responses: { 200: ok('Events list.', 'Lista de eventos.'), ...GH_ERRORS },
      'x-sample': { path: '/v2/github/users/mdcyt/events' },
    },
  },
  '/v2/github/users/{username}/orgs': {
    get: {
      operationId: 'getGithubUserOrgs', tags: [TAG],
      summary: L('User organizations', 'Organizaciones del usuario'),
      description: L('Returns { username, organizations: [{ id, login, avatarUrl, description, url }] }. Data is refreshed at most every 6 h.', 'Devuelve { username, organizations: [{ id, login, avatarUrl, description, url }] }. Los datos se actualizan como máximo cada 6 h.'),
      parameters: [USERNAME],
      responses: { 200: ok('Organizations list.', 'Lista de organizaciones.'), ...GH_ERRORS },
      'x-sample': { path: '/v2/github/users/mdcyt/orgs' },
    },
  },
  '/v2/github/users/{username}/organizations': {
    get: {
      operationId: 'getGithubUserOrganizations', tags: [TAG],
      summary: L('User organizations (alias)', 'Organizaciones del usuario (alias)'),
      description: L('Legacy regex route; canonical form of GET /v2/github/users/{username}/orgs. Returns enriched organizations { organizations: [...] }. Data is refreshed at most every 6 h.', 'Ruta regex legacy; forma canónica de GET /v2/github/users/{username}/orgs. Devuelve organizaciones enriquecidas { organizations: [...] }. Los datos se actualizan como máximo cada 6 h.'),
      parameters: [USERNAME],
      responses: { 200: ok('Organizations list.', 'Lista de organizaciones.'), ...GH_ERRORS },
      'x-sample': { path: '/v2/github/users/mdcyt/organizations' },
    },
  },
  '/v2/github/users/{username}/stars': {
    get: {
      operationId: 'getGithubUserStars', tags: [TAG],
      summary: L('User starred repositories', 'Repositorios marcados del usuario'),
      description: L('Returns { repositories: [...] } the user starred. Data is refreshed periodically.', 'Devuelve { repositories: [...] } que el usuario marcó con estrella. Los datos se actualizan periódicamente.'),
      parameters: [USERNAME],
      responses: { 200: ok('Starred repositories.', 'Repositorios con estrella.'), ...GH_ERRORS },
      'x-sample': { path: '/v2/github/users/mdcyt/stars' },
    },
  },
  '/v2/github/users/{username}/watched': {
    get: {
      operationId: 'getGithubUserWatched', tags: [TAG],
      summary: L('User watched repositories', 'Repositorios observados del usuario'),
      description: L('Returns { repositories: [...] } the user watches. Data is refreshed periodically.', 'Devuelve { repositories: [...] } que el usuario observa. Los datos se actualizan periódicamente.'),
      parameters: [USERNAME],
      responses: { 200: ok('Watched repositories.', 'Repositorios observados.'), ...GH_ERRORS },
      'x-example-source': 'fixture',
    },
  },
  '/v2/github/repositories/{username}/{repository}': {
    get: {
      operationId: 'getGithubRepository', tags: [TAG],
      summary: L('Repository details', 'Detalles del repositorio'),
      description: L('Returnsthe mapped repository data. Data is refreshed periodically.', 'Devuelve los datos del repositorio mapeados. Los datos se actualizan periódicamente.'),
      parameters: [USERNAME, REPOSITORY],
      responses: { 200: ok('Repository object.', 'Objeto de repositorio.'), ...GH_ERRORS },
      'x-sample': { path: '/v2/github/repositories/mdcyt/api.mdcdev.me' },
    },
  },
  '/v2/github/repositories/{username}/{repository}/languages': {
    get: {
      operationId: 'getGithubRepositoryLanguages', tags: [TAG],
      summary: L('Repository languages', 'Lenguajes del repositorio'),
      description: L('Returns the language breakdown (bytes per language).', 'Devuelve el desglose de lenguajes (bytes por lenguaje).'),
      parameters: [USERNAME, REPOSITORY],
      responses: { 200: ok('Languages map.', 'Mapa de lenguajes.'), ...GH_ERRORS },
      'x-sample': { path: '/v2/github/repositories/mdcyt/api.mdcdev.me/languages' },
    },
  },
  '/v2/github/repositories/{username}/{repository}/topics': {
    get: {
      operationId: 'getGithubRepositoryTopics', tags: [TAG],
      summary: L('Repository topics', 'Temas del repositorio'),
      description: L('Returns the repository topics list.', 'Devuelve la lista de temas del repositorio.'),
      parameters: [USERNAME, REPOSITORY],
      responses: { 200: ok('Topics list.', 'Lista de temas.'), ...GH_ERRORS },
      'x-sample': { path: '/v2/github/repositories/mdcyt/api.mdcdev.me/topics' },
    },
  },
  '/v2/github/repositories/{username}/{repository}/contributors': {
    get: {
      operationId: 'getGithubRepositoryContributors', tags: [TAG],
      summary: L('Repository contributors', 'Contribuidores del repositorio'),
      description: L('Returns the contributors list with contribution counts.', 'Devuelve la lista de contribuidores con conteos de contribuciones.'),
      parameters: [USERNAME, REPOSITORY],
      responses: { 200: ok('Contributors list.', 'Lista de contribuidores.'), ...GH_ERRORS },
      'x-sample': { path: '/v2/github/repositories/mdcyt/api.mdcdev.me/contributors' },
    },
  },
  '/v2/github/repositories/{username}/{repository}/forks': {
    get: {
      operationId: 'getGithubRepositoryForks', tags: [TAG],
      summary: L('Repository forks', 'Forks del repositorio'),
      description: L('Returns the forks list.', 'Devuelve la lista de forks.'),
      parameters: [USERNAME, REPOSITORY],
      responses: { 200: ok('Forks list.', 'Lista de forks.'), ...GH_ERRORS },
      'x-sample': { path: '/v2/github/repositories/mdcyt/api.mdcdev.me/forks' },
    },
  },
  '/v2/github/repositories/{username}/{repository}/stars': {
    get: {
      operationId: 'getGithubRepositoryStars', tags: [TAG],
      summary: L('Repository stargazers', 'Stargazers del repositorio'),
      description: L('Returns the stargazers list.', 'Devuelve la lista de stargazers.'),
      parameters: [USERNAME, REPOSITORY],
      responses: { 200: ok('Stargazers list.', 'Lista de stargazers.'), ...GH_ERRORS },
      'x-example-source': 'fixture',
    },
  },
  '/v2/github/repositories/{username}/{repository}/watchers': {
    get: {
      operationId: 'getGithubRepositoryWatchers', tags: [TAG],
      summary: L('Repository watchers', 'Watchers del repositorio'),
      description: L('Returns the watchers list.', 'Devuelve la lista de watchers.'),
      parameters: [USERNAME, REPOSITORY],
      responses: { 200: ok('Watchers list.', 'Lista de watchers.'), ...GH_ERRORS },
      'x-example-source': 'fixture',
    },
  },
  '/v2/github/repositories/{username}/{repository}/releases/latest': {
    get: {
      operationId: 'getGithubRepositoryLatestRelease', tags: [TAG],
      summary: L('Latest release', 'Última release'),
      description: L('Returns the latest non-prerelease release { id, tagName, name, body, draft, prerelease, createdAt, publishedAt, url, author, assets }. 404 if the repo only has prereleases or none. Data is refreshed at most every 1 h.', 'Devuelve la última release no-prerelease { id, tagName, name, body, draft, prerelease, createdAt, publishedAt, url, author, assets }. 404 si el repo solo tiene prereleases o ninguna. Los datos se actualizan como máximo cada 1 h.'),
      parameters: [USERNAME, REPOSITORY],
      responses: { 200: ok('Release object.', 'Objeto de release.'), ...GH_ERRORS },
      'x-sample': { path: '/v2/github/repositories/expressjs/express/releases/latest' },
    },
  },
  '/v2/github/repositories/{username}/{repository}/releases': {
    get: {
      operationId: 'getGithubRepositoryReleases', tags: [TAG],
      summary: L('Releases (paginated)', 'Releases (paginado)'),
      description: L('Returns { releases: [...] } with the full release shape including assets and author. Data is refreshed at most every 1 h.', 'Devuelve { releases: [...] } con la forma completa de release incluyendo assets y autor. Los datos se actualizan como máximo cada 1 h.'),
      parameters: [USERNAME, REPOSITORY, PAGE, PER_PAGE],
      responses: { 200: ok('Releases list.', 'Lista de releases.'), ...errors([[400, 'Invalid pagination values.', 'Valores de paginación inválidos.']]), ...GH_ERRORS },
      'x-sample': { path: '/v2/github/repositories/mdcyt/api.mdcdev.me/releases' },
    },
  },
  '/v2/github/repositories/{username}/{repository}/commits': {
    get: {
      operationId: 'getGithubRepositoryCommits', tags: [TAG],
      summary: L('Commits (paginated)', 'Commits (paginado)'),
      description: L('Returns { commits: [{ sha, message, url, date, author: { name, login, avatarUrl } }] } — author emails are never included. Data is refreshed at most every 1 h.', 'Devuelve { commits: [{ sha, message, url, date, author: { name, login, avatarUrl } }] } — los emails de autor nunca se incluyen. Los datos se actualizan como máximo cada 1 h.'),
      parameters: [USERNAME, REPOSITORY, PAGE, PER_PAGE,
        queryParam('sha', 'Branch name or commit SHA (max 100 chars).', 'Nombre de rama o SHA de commit (máx. 100 caracteres).', { maxLength: 100 })],
      responses: { 200: ok('Commits list.', 'Lista de commits.'), ...errors([[400, 'Invalid pagination or sha values.', 'Valores de paginación o sha inválidos.']]), ...GH_ERRORS },
      'x-sample': { path: '/v2/github/repositories/mdcyt/api.mdcdev.me/commits?per_page=3' },
    },
  },
  '/v2/github/repositories/{username}/{repository}/issues': {
    get: {
      operationId: 'getGithubRepositoryIssues', tags: [TAG],
      summary: L('Issues (paginated)', 'Issues (paginado)'),
      description: L('Returns { issues: [...] } — pull requests are excluded. Data is refreshed at most every 1 h.', 'Devuelve { issues: [...] } — los pull requests se excluyen. Los datos se actualizan como máximo cada 1 h.'),
      parameters: [USERNAME, REPOSITORY, PAGE, PER_PAGE,
        queryParam('state', 'Issue state filter.', 'Filtro de estado del issue.', { enum: ['open', 'closed', 'all'], default: 'open' })],
      responses: { 200: ok('Issues list.', 'Lista de issues.'), ...errors([[400, 'Invalid pagination or state.', 'Paginación o estado inválidos.']]), ...GH_ERRORS },
      'x-sample': { path: '/v2/github/repositories/mdcyt/api.mdcdev.me/issues?state=all' },
    },
  },
  '/v2/github/repositories/{username}/{repository}/pulls': {
    get: {
      operationId: 'getGithubRepositoryPulls', tags: [TAG],
      summary: L('Pull requests (paginated)', 'Pull requests (paginado)'),
      description: L('Returns { pulls: [...] } with head/base refs and merged flag. Data is refreshed at most every 1 h.', 'Devuelve { pulls: [...] } con refs head/base y flag merged. Los datos se actualizan como máximo cada 1 h.'),
      parameters: [USERNAME, REPOSITORY, PAGE, PER_PAGE,
        queryParam('state', 'Pull request state filter.', 'Filtro de estado del pull request.', { enum: ['open', 'closed', 'all'], default: 'open' })],
      responses: { 200: ok('Pull requests list.', 'Lista de pull requests.'), ...errors([[400, 'Invalid pagination or state.', 'Paginación o estado inválidos.']]), ...GH_ERRORS },
      'x-sample': { path: '/v2/github/repositories/mdcyt/api.mdcdev.me/pulls?state=all&per_page=3' },
    },
  },
  '/v2/github/repositories/{username}/{repository}/readme': {
    get: {
      operationId: 'getGithubRepositoryReadme', tags: [TAG],
      summary: L('Repository README', 'README del repositorio'),
      description: L('Returns { name, path, url, downloadUrl, content } with the base64-decoded README text. Data is refreshed at most every 1 h.', 'Devuelve { name, path, url, downloadUrl, content } con el texto del README decodificado de base64. Los datos se actualizan como máximo cada 1 h.'),
      parameters: [USERNAME, REPOSITORY],
      responses: { 200: ok('README object.', 'Objeto README.'), ...GH_ERRORS },
      'x-sample': { path: '/v2/github/repositories/mdcyt/api.mdcdev.me/readme' },
    },
  },
};
