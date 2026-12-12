const { L, errors, pathParam, ok } = require('../helpers');

const TAG = 'Discord (v1, legacy)';

const redirectResp = (en, es) => ({
  description: L(en, es),
  content: { 'text/plain': { schema: { type: 'string' } } },
});

const legacy = (operationId, summaryEn, summaryEs, descEn, descEs, parameters, responses, sample) => ({
  get: {
    operationId,
    tags: [TAG],
    deprecated: true,
    summary: L(summaryEn, summaryEs),
    description: L(descEn, descEs),
    ...(parameters ? { parameters } : {}),
    responses,
    ...(sample ? { 'x-sample': sample } : {}),
  },
});

const v2Note = (v2path) => ({
  en: `Legacy v1 endpoint. Use the v2 equivalent: GET ${v2path}.`,
  es: `Endpoint v1 obsoleto. Usa el equivalente v2: GET ${v2path}.`,
});

module.exports = {
  '/v1/applications/@me': legacy('getV1ApplicationMe', 'Owner application redirect (legacy)', 'Redirección a la aplicación del dueño (legacy)',
    v2Note('/v2/discord/applications/{id}').en + ' Redirects to the owner bot application.',
    v2Note('/v2/discord/applications/{id}').es + ' Redirige a la aplicación del bot del dueño.',
    null, { 302: redirectResp('Redirect to the application endpoint.', 'Redirección al endpoint de aplicación.') }),
  '/v1/applications/{id}': legacy('getV1Application', 'Application by ID (legacy)', 'Aplicación por ID (legacy)',
    v2Note('/v2/discord/applications/{id}').en, v2Note('/v2/discord/applications/{id}').es,
    [pathParam('id', 'Application snowflake ID.', 'ID snowflake de la aplicación.')],
    { 200: ok('Application object.', 'Objeto de aplicación.'), ...errors([[404, 'Application not found (code 14001).', 'Aplicación no encontrada (código 14001).'], [502, 'Discord API error.', 'Error de la API de Discord.']]) },
    { path: '/v1/applications/1145470626178535625' }),
  '/v1/experiments': legacy('getV1Experiments', 'All experiments (legacy)', 'Todos los experiments (legacy)',
    v2Note('/v2/discord/experiments').en, v2Note('/v2/discord/experiments').es,
    null, { 200: ok('Experiments dataset.', 'Dataset de experiments.'), ...errors([[502, 'Data source error.', 'Error de la fuente de datos.']]) },
    { path: '/v1/experiments' }),
  '/v1/experiments/guilds': legacy('getV1ExperimentsGuilds', 'Guild experiments (legacy)', 'Experiments de servidores (legacy)',
    v2Note('/v2/discord/experiments/guilds').en, v2Note('/v2/discord/experiments/guilds').es,
    null, { 200: ok('Guild experiments.', 'Experiments de servidores.'), ...errors([[502, 'Data source error.', 'Error de la fuente de datos.']]) },
    { path: '/v1/experiments/guilds' }),
  '/v1/experiments/users': legacy('getV1ExperimentsUsers', 'User experiments (legacy)', 'Experiments de usuarios (legacy)',
    v2Note('/v2/discord/experiments/users').en, v2Note('/v2/discord/experiments/users').es,
    null, { 200: ok('User experiments.', 'Experiments de usuarios.'), ...errors([[502, 'Data source error.', 'Error de la fuente de datos.']]) },
    { path: '/v1/experiments/users' }),
  '/v1/guilds/{id}': legacy('getV1Guild', 'Guild by ID (legacy)', 'Servidor por ID (legacy)',
    v2Note('/v2/discord/guilds/{id}').en, v2Note('/v2/discord/guilds/{id}').es,
    [pathParam('id', 'Guild snowflake ID.', 'ID snowflake del servidor.')],
    { 200: ok('Guild object.', 'Objeto de servidor.'), ...errors([[404, 'Guild not found (code 13001).', 'Servidor no encontrado (código 13001).'], [502, 'Discord API error.', 'Error de la API de Discord.']]) },
    { path: '/v1/guilds/949096817050648636' }),
  '/v1/invites/@me': legacy('getV1InviteMe', 'Owner invite redirect (legacy)', 'Redirección al invite del dueño (legacy)',
    v2Note('/v2/discord/invites/@me').en, v2Note('/v2/discord/invites/@me').es,
    null, { 302: redirectResp('Redirect to the invite endpoint.', 'Redirección al endpoint de invite.') }),
  '/v1/invites/{code}': legacy('getV1Invite', 'Invite by code (legacy)', 'Invite por código (legacy)',
    v2Note('/v2/discord/invites/{code}').en, v2Note('/v2/discord/invites/{code}').es,
    [pathParam('code', 'Invite code.', 'Código de invite.')],
    { 200: ok('Invite object.', 'Objeto de invite.'), ...errors([[404, 'Invite not found (code 12002).', 'Invite no encontrado (código 12002).'], [502, 'Discord API error.', 'Error de la API de Discord.']]) },
    { path: '/v1/invites/dae' }),
  '/v1/users/@me': legacy('getV1UserMe', 'Owner user redirect (legacy)', 'Redirección al usuario del dueño (legacy)',
    v2Note('/v2/discord/users/@me').en, v2Note('/v2/discord/users/@me').es,
    null, { 302: redirectResp('Redirect to the user endpoint.', 'Redirección al endpoint de usuario.') }),
  '/v1/users/{id}': legacy('getV1User', 'User by ID (legacy)', 'Usuario por ID (legacy)',
    v2Note('/v2/discord/users/{id}').en, v2Note('/v2/discord/users/{id}').es,
    [pathParam('id', 'User snowflake ID.', 'ID snowflake del usuario.')],
    { 200: ok('User object.', 'Objeto de usuario.'), ...errors([[404, 'User not found (code 11001).', 'Usuario no encontrado (código 11001).'], [502, 'Discord API error.', 'Error de la API de Discord.']]) },
    { path: '/v1/users/1103388964485869609' }),
  '/v1/users/{id}/avatar': legacy('getV1UserAvatar', 'User avatar image (legacy)', 'Imagen de avatar de usuario (legacy)',
    v2Note('/v2/discord/users/{id}/avatar').en, v2Note('/v2/discord/users/{id}/avatar').es,
    [pathParam('id', 'User snowflake ID.', 'ID snowflake del usuario.')],
    { 302: redirectResp('Redirect to the CDN image.', 'Redirección a la imagen CDN.'), ...errors([[404, 'User not found (code 11001).', 'Usuario no encontrado (código 11001).'], [502, 'Discord API error.', 'Error de la API de Discord.']]) }),
  '/v1/users/{id}/banner': legacy('getV1UserBanner', 'User banner image (legacy)', 'Imagen de banner de usuario (legacy)',
    v2Note('/v2/discord/users/{id}/banner').en, v2Note('/v2/discord/users/{id}/banner').es,
    [pathParam('id', 'User snowflake ID.', 'ID snowflake del usuario.')],
    { 302: redirectResp('Redirect to the CDN image.', 'Redirección a la imagen CDN.'), ...errors([[404, 'User not found or has no banner (codes 11001/11004).', 'Usuario no encontrado o sin banner (códigos 11001/11004).'], [502, 'Discord API error.', 'Error de la API de Discord.']]) }),
};
