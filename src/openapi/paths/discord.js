const { L, errors, pathParam, ok } = require('../helpers');

const SNOWFLAKE = pathParam('id', 'Discord snowflake ID.', 'ID snowflake de Discord.', { pattern: '^\\d{17,20}$' });
const redirectResp = (en, es) => ({
  description: L(en, es),
  content: { 'text/plain': { schema: { type: 'string' } } },
});

module.exports = {
  '/v2/discord/applications/{id}': {
    get: {
      operationId: 'getDiscordApplication',
      tags: ['Discord'],
      summary: L('Application by ID', 'Aplicación por ID'),
      description: L('Returns public Discord application data (bot profile) via the Discord API.', 'Devuelve datos públicos de una aplicación de Discord (perfil del bot) vía la API de Discord.'),
      parameters: [pathParam('id', 'Application (bot) snowflake ID.', 'ID snowflake de la aplicación (bot).', { pattern: '^\\d+$' })],
      responses: {
        200: ok(L('Application object.', 'Objeto de aplicación.')),
        ...errors([[404, 'Application not found (code 14001).', 'Aplicación no encontrada (código 14001).'], [502, 'Discord API error.', 'Error de la API de Discord.']]),
      },
      'x-sample': { path: '/v2/discord/applications/1145470626178535625' },
    },
  },
  '/v2/discord/experiments': {
    get: {
      operationId: 'getDiscordExperiments',
      tags: ['Discord'],
      summary: L('All experiments', 'Todos los experiments'),
      description: L('Returns the full Discord experiments (feature rollouts) dataset.', 'Devuelve el dataset completo de experiments (rollouts de funciones) de Discord.'),
      responses: {
        200: ok(L('Experiments dataset.', 'Dataset de experiments.')),
        ...errors([[502, 'Data source error.', 'Error de la fuente de datos.']]),
      },
      'x-sample': { path: '/v2/discord/experiments' },
    },
  },
  '/v2/discord/experiments/guilds': {
    get: {
      operationId: 'getDiscordExperimentsGuilds',
      tags: ['Discord'],
      summary: L('Guild experiments', 'Experiments de servidores'),
      description: L('Returns only the guild-type experiment rollouts.', 'Devuelve solo los rollouts de experiments de tipo servidor.'),
      responses: {
        200: ok(L('Guild experiments.', 'Experiments de servidores.')),
        ...errors([[502, 'Data source error.', 'Error de la fuente de datos.']]),
      },
      'x-sample': { path: '/v2/discord/experiments/guilds' },
    },
  },
  '/v2/discord/experiments/users': {
    get: {
      operationId: 'getDiscordExperimentsUsers',
      tags: ['Discord'],
      summary: L('User experiments', 'Experiments de usuarios'),
      description: L('Returns only the user-type experiment rollouts.', 'Devuelve solo los rollouts de experiments de tipo usuario.'),
      responses: {
        200: ok(L('User experiments.', 'Experiments de usuarios.')),
        ...errors([[502, 'Data source error.', 'Error de la fuente de datos.']]),
      },
      'x-sample': { path: '/v2/discord/experiments/users' },
    },
  },
  '/v2/discord/guilds/{id}': {
    get: {
      operationId: 'getDiscordGuild',
      tags: ['Discord'],
      summary: L('Guild by ID', 'Servidor por ID'),
      description: L('Returns public Discord guild (server) data: name, icon, features, counts.', 'Devuelve datos públicos de un servidor de Discord: nombre, icono, features, conteos.'),
      parameters: [SNOWFLAKE],
      responses: {
        200: ok(L('Guild object.', 'Objeto de servidor.')),
        ...errors([[404, 'Guild not found (code 13001) or unavailable (13002).', 'Servidor no encontrado (código 13001) o no disponible (13002).'], [502, 'Discord API error.', 'Error de la API de Discord.']]),
      },
      'x-sample': { path: '/v2/discord/guilds/949096817050648636' },
    },
  },
  '/v2/discord/invites/@me': {
    get: {
      operationId: 'getDiscordInviteMe',
      tags: ['Discord'],
      summary: L('Owner server invite redirect', 'Redirección al invite del servidor del dueño'),
      description: L('302 redirect to the configured owner server invite (OWNER_DISCORD_SERVER_INVITE).', 'Redirección 302 al invite del servidor del dueño configurado (OWNER_DISCORD_SERVER_INVITE).'),
      responses: { 302: redirectResp('Redirect to the invite endpoint.', 'Redirección al endpoint de invite.') },
    },
  },
  '/v2/discord/invites/{code}': {
    get: {
      operationId: 'getDiscordInvite',
      tags: ['Discord'],
      summary: L('Invite by code', 'Invite por código'),
      description: L('Returns public invite data: guild, channel, inviter, expiration.', 'Devuelve datos públicos de un invite: servidor, canal, invitador, expiración.'),
      parameters: [pathParam('code', 'Invite code.', 'Código de invite.')],
      responses: {
        200: ok(L('Invite object.', 'Objeto de invite.')),
        ...errors([[400, 'Invalid invite code (code 12001).', 'Código de invite inválido (código 12001).'], [404, 'Invite not found (code 12002) or expired (12003).', 'Invite no encontrado (código 12002) o expirado (12003).'], [502, 'Discord API error.', 'Error de la API de Discord.']]),
      },
      'x-sample': { path: '/v2/discord/invites/dae' },
    },
  },
  '/v2/discord/users/@me': {
    get: {
      operationId: 'getDiscordUserMe',
      tags: ['Discord'],
      summary: L('Owner user redirect', 'Redirección al usuario del dueño'),
      description: L('302 redirect to the configured owner user (OWNER_DISCORD_ID).', 'Redirección 302 al usuario del dueño configurado (OWNER_DISCORD_ID).'),
      responses: { 302: redirectResp('Redirect to the user endpoint.', 'Redirección al endpoint de usuario.') },
    },
  },
  '/v2/discord/users/{id}': {
    get: {
      operationId: 'getDiscordUser',
      tags: ['Discord'],
      summary: L('User by ID', 'Usuario por ID'),
      description: L('Returns public Discord user data via the bot API: username, avatar, badges, banner.', 'Devuelve datos públicos de un usuario de Discord vía la API del bot: username, avatar, insignias, banner.'),
      parameters: [SNOWFLAKE],
      responses: {
        200: ok(L('User object.', 'Objeto de usuario.')),
        ...errors([[404, 'User not found (code 11001); bots/webhooks rejected (11002/11003).', 'Usuario no encontrado (código 11001); bots/webhooks rechazados (11002/11003).'], [502, 'Discord API error.', 'Error de la API de Discord.']]),
      },
      'x-sample': { path: '/v2/discord/users/1103388964485869609' },
    },
  },
  '/v2/discord/users/{id}/presence': {
    get: {
      operationId: 'getDiscordUserPresence',
      tags: ['Discord'],
      summary: L('User presence (Lanyard)', 'Presencia de usuario (Lanyard)'),
      description: L('Returns live presence via api.lanyard.rest: status, active platforms, custom status, activities, Spotify, kv. Data is refreshed at most every 15 s. Rate limit 60 req/min. The user must be monitored by Lanyard (member of the Lanyard Discord server).', 'Devuelve la presencia en vivo vía api.lanyard.rest: estado, plataformas activas, estado personalizado, actividades, Spotify, kv. Los datos se actualizan como máximo cada 15 s. Límite 60 req/min. El usuario debe estar monitorizado por Lanyard (miembro del servidor de Discord de Lanyard).'),
      parameters: [pathParam('id', 'Discord snowflake ID (17-20 digits).', 'ID snowflake de Discord (17-20 dígitos).', { pattern: '^\\d{17,20}$' })],
      responses: {
        200: ok(L('Presence object.', 'Objeto de presencia.')),
        ...errors([[400, 'Invalid ID format.', 'Formato de ID inválido.'], [404, 'User not monitored by Lanyard (code 11001).', 'Usuario no monitorizado por Lanyard (código 11001).'], [502, 'Lanyard data source error.', 'Error de la fuente de datos de Lanyard.']]),
      },
      'x-sample': { path: '/v2/discord/users/1103388964485869609/presence' },
    },
  },
  '/v2/discord/users/{id}/avatar': {
    get: {
      operationId: 'getDiscordUserAvatar',
      tags: ['Discord'],
      summary: L('User avatar image', 'Imagen de avatar de usuario'),
      description: L('302 redirect to the user avatar CDN URL. An optional `.{ext}` suffix is accepted (e.g. `/avatar.png`).', 'Redirección 302 a la URL CDN del avatar del usuario. Se acepta un sufijo `.{ext}` opcional (ej. `/avatar.png`).'),
      parameters: [SNOWFLAKE],
      responses: {
        302: redirectResp('Redirect to the CDN image.', 'Redirección a la imagen CDN.'),
        ...errors([[404, 'User not found (code 11001).', 'Usuario no encontrado (código 11001).'], [502, 'Discord API error.', 'Error de la API de Discord.']]),
      },
    },
  },
  '/v2/discord/users/{id}/banner': {
    get: {
      operationId: 'getDiscordUserBanner',
      tags: ['Discord'],
      summary: L('User banner image', 'Imagen de banner de usuario'),
      description: L('302 redirect to the user banner CDN URL. Optional `.{ext}` suffix accepted. Users without a banner return 404 (code 11004).', 'Redirección 302 a la URL CDN del banner del usuario. Se acepta sufijo `.{ext}` opcional. Usuarios sin banner devuelven 404 (código 11004).'),
      parameters: [SNOWFLAKE],
      responses: {
        302: redirectResp('Redirect to the CDN image.', 'Redirección a la imagen CDN.'),
        ...errors([[404, 'User not found or has no banner (codes 11001/11004).', 'Usuario no encontrado o sin banner (códigos 11001/11004).'], [502, 'Discord API error.', 'Error de la API de Discord.']]),
      },
    },
  },
  '/v2/discord/users/{id}/avatar-decoration': {
    get: {
      operationId: 'getDiscordUserAvatarDecoration',
      tags: ['Discord'],
      summary: L('User avatar decoration', 'Decoración de avatar de usuario'),
      description: L('302 redirect to the avatar decoration CDN URL. Also reachable as `avatardecoration`, `avatar-decorator` or `avatardecorator`; optional `.{ext}` suffix.', 'Redirección 302 a la URL CDN de la decoración de avatar. También accesible como `avatardecoration`, `avatar-decorator` o `avatardecorator`; sufijo `.{ext}` opcional.'),
      parameters: [SNOWFLAKE],
      responses: {
        302: redirectResp('Redirect to the CDN image.', 'Redirección a la imagen CDN.'),
        ...errors([[404, 'User not found or has no decoration (codes 11001/11004).', 'Usuario no encontrado o sin decoración (códigos 11001/11004).'], [502, 'Discord API error.', 'Error de la API de Discord.']]),
      },
    },
  },
  '/v2/discord/users/{id}/clan-badge': {
    get: {
      operationId: 'getDiscordUserClanBadge',
      tags: ['Discord'],
      summary: L('User clan badge', 'Insignia de clan de usuario'),
      description: L('302 redirect to the clan badge CDN URL. Also reachable as `clanbadge`; optional `.{ext}` suffix.', 'Redirección 302 a la URL CDN de la insignia de clan. También accesible como `clanbadge`; sufijo `.{ext}` opcional.'),
      parameters: [SNOWFLAKE],
      responses: {
        302: redirectResp('Redirect to the CDN image.', 'Redirección a la imagen CDN.'),
        ...errors([[404, 'User not found or has no clan badge (codes 11001/11004).', 'Usuario no encontrado o sin insignia de clan (códigos 11001/11004).'], [502, 'Discord API error.', 'Error de la API de Discord.']]),
      },
    },
  },
};
