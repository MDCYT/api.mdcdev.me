const { L, errors, pathParam, ok } = require('../helpers');

const TAG = 'Twitter';
const USERNAME = pathParam('username', 'Twitter/X username (handle).', 'Nombre de usuario (handle) de Twitter/X.');
const TWEET_ID = pathParam('id', 'Tweet ID.', 'ID del tweet.');
const TW_ERRORS = errors([[404, 'User or tweet not found (codes 15001/17001).', 'Usuario o tweet no encontrado (códigos 15001/17001).'], [502, 'Twitter data source error (rate limit: code 10008, fetch error: 15003).', 'Error de la fuente de datos de Twitter (límite: código 10008, error de obtención: 15003).']]);

const redirectResp = { description: L('Redirect to the image URL.', 'Redirección a la URL de la imagen.'), content: { 'text/plain': { schema: { type: 'string' } } } };

module.exports = {
  '/v2/twitter/users/{username}': {
    get: {
      operationId: 'getTwitterUser', tags: [TAG],
      summary: L('User profile', 'Perfil de usuario'),
      description: L('Returns public Twitter/X user profile data.', 'Devuelve datos públicos del perfil de un usuario de Twitter/X.'),
      parameters: [USERNAME],
      responses: { 200: ok('User object.', 'Objeto de usuario.'), ...TW_ERRORS },
      'x-sample': { path: '/v2/twitter/users/mdc_dev' },
    },
  },
  '/v2/twitter/users/{username}/avatar': {
    get: {
      operationId: 'getTwitterUserAvatar', tags: [TAG],
      summary: L('User avatar', 'Avatar de usuario'),
      description: L('302 redirect to the user profile image URL. Optional `.{ext}` suffix accepted.', 'Redirección 302 a la URL de imagen de perfil. Se acepta sufijo `.{ext}` opcional.'),
      parameters: [USERNAME],
      responses: { 302: redirectResp, ...TW_ERRORS },
    },
  },
  '/v2/twitter/users/{username}/banner': {
    get: {
      operationId: 'getTwitterUserBanner', tags: [TAG],
      summary: L('User banner', 'Banner de usuario'),
      description: L('302 redirect to the user profile banner URL. Optional `.{ext}` suffix accepted.', 'Redirección 302 a la URL del banner de perfil. Se acepta sufijo `.{ext}` opcional.'),
      parameters: [USERNAME],
      responses: { 302: redirectResp, ...TW_ERRORS },
    },
  },
  '/v2/twitter/users/{username}/tweets': {
    get: {
      operationId: 'getTwitterUserTweets', tags: [TAG],
      summary: L('User tweets', 'Tweets del usuario'),
      description: L('Returns { tweets: [...] } from the user timeline.', 'Devuelve { tweets: [...] } de la línea de tiempo del usuario.'),
      parameters: [USERNAME],
      responses: { 200: ok('Tweets list.', 'Lista de tweets.'), ...TW_ERRORS },
      'x-sample': { path: '/v2/twitter/users/mdc_dev/tweets' },
    },
  },
  '/v2/twitter/users/{username}/replies': {
    get: {
      operationId: 'getTwitterUserReplies', tags: [TAG],
      summary: L('User replies', 'Respuestas del usuario'),
      description: L('Returns { tweets: [...] } of user replies.', 'Devuelve { tweets: [...] } de respuestas del usuario.'),
      parameters: [USERNAME],
      responses: { 200: ok('Replies list.', 'Lista de respuestas.'), ...TW_ERRORS },
      'x-sample': { path: '/v2/twitter/users/mdc_dev/replies' },
    },
  },
  '/v2/twitter/users/{username}/likes': {
    get: {
      operationId: 'getTwitterUserLikes', tags: [TAG],
      summary: L('User liked tweets', 'Tweets que le gustan al usuario'),
      description: L('Returns the user liked tweets.', 'Devuelve los tweets que le gustan al usuario.'),
      parameters: [USERNAME],
      responses: { 200: ok('Liked tweets.', 'Tweets favoritos.'), ...TW_ERRORS },
      'x-sample': { path: '/v2/twitter/users/mdc_dev/likes' },
    },
  },
  '/v2/twitter/users/{username}/followers': {
    get: {
      operationId: 'getTwitterUserFollowers', tags: [TAG],
      summary: L('User followers', 'Seguidores del usuario'),
      description: L('Returns { users: [...] } of followers.', 'Devuelve { users: [...] } de seguidores.'),
      parameters: [USERNAME],
      responses: { 200: ok('Followers list.', 'Lista de seguidores.'), ...TW_ERRORS },
      'x-sample': { path: '/v2/twitter/users/mdc_dev/followers' },
    },
  },
  '/v2/twitter/users/{username}/following': {
    get: {
      operationId: 'getTwitterUserFollowing', tags: [TAG],
      summary: L('User following', 'Seguidos del usuario'),
      description: L('Returns { users: [...] } of accounts the user follows.', 'Devuelve { users: [...] } de cuentas que el usuario sigue.'),
      parameters: [USERNAME],
      responses: { 200: ok('Following list.', 'Lista de seguidos.'), ...TW_ERRORS },
      'x-sample': { path: '/v2/twitter/users/mdc_dev/following' },
    },
  },
  '/v2/twitter/users/{username}/media': {
    get: {
      operationId: 'getTwitterUserMedia', tags: [TAG],
      summary: L('User media', 'Media del usuario'),
      description: L('Returns the media timeline of the user.', 'Devuelve la línea de tiempo de media del usuario.'),
      parameters: [USERNAME],
      responses: { 200: ok('Media list.', 'Lista de media.'), ...TW_ERRORS },
      'x-sample': { path: '/v2/twitter/users/mdc_dev/media' },
    },
  },
  '/v2/twitter/users/{username}/highlights': {
    get: {
      operationId: 'getTwitterUserHighlights', tags: [TAG],
      summary: L('User highlights', 'Destacados del usuario'),
      description: L('Returns { tweets: [...] } of highlighted tweets.', 'Devuelve { tweets: [...] } de tweets destacados.'),
      parameters: [USERNAME],
      responses: { 200: ok('Highlights list.', 'Lista de destacados.'), ...TW_ERRORS },
      'x-sample': { path: '/v2/twitter/users/mdc_dev/highlights' },
    },
  },
  '/v2/twitter/users/{username}/subscriptions': {
    get: {
      operationId: 'getTwitterUserSubscriptions', tags: [TAG],
      summary: L('User subscriptions', 'Suscripciones del usuario'),
      description: L('Returns { users: [...] } of subscription accounts.', 'Devuelve { users: [...] } de cuentas suscritas.'),
      parameters: [USERNAME],
      responses: { 200: ok('Subscriptions list.', 'Lista de suscripciones.'), ...TW_ERRORS },
      'x-sample': { path: '/v2/twitter/users/mdc_dev/subscriptions' },
    },
  },
  '/v2/twitter/tweets/{id}': {
    get: {
      operationId: 'getTwitterTweet', tags: [TAG],
      summary: L('Tweet by ID', 'Tweet por ID'),
      description: L('Returns public tweet data.', 'Devuelve datos públicos de un tweet.'),
      parameters: [TWEET_ID],
      responses: { 200: ok('Tweet object.', 'Objeto de tweet.'), ...TW_ERRORS },
      'x-sample': { path: '/v2/twitter/tweets/1993948815859040437' },
    },
  },
  '/v2/twitter/tweets/{id}/likes': {
    get: {
      operationId: 'getTwitterTweetLikes', tags: [TAG],
      summary: L('Tweet likes (unavailable)', 'Likes del tweet (no disponible)'),
      description: L('Always returns { users: [], message } — the data source does not expose tweet likes.', 'Siempre devuelve { users: [], message } — la fuente de datos no expone los likes de un tweet.'),
      parameters: [TWEET_ID],
      responses: { 200: ok('Empty users list with explanatory message.', 'Lista de usuarios vacía con mensaje explicativo.') },
      'x-sample': { path: '/v2/twitter/tweets/1993948815859040437/likes' },
    },
  },
  '/v2/twitter/tweets/{id}/retweets': {
    get: {
      operationId: 'getTwitterTweetRetweets', tags: [TAG],
      summary: L('Tweet retweeters', 'Retweeters del tweet'),
      description: L('Returns { users: [...] } of users who retweeted. 404 when unavailable.', 'Devuelve { users: [...] } de usuarios que retuitearon. 404 cuando no está disponible.'),
      parameters: [TWEET_ID],
      responses: { 200: ok('Retweeters list.', 'Lista de retweeters.'), ...errors([[404, 'Not available for this tweet.', 'No disponible para este tweet.']]), ...TW_ERRORS },
      'x-sample': { path: '/v2/twitter/tweets/1993948815859040437/retweets' },
    },
  },
  '/v2/twitter/tweets/{id}/media': {
    get: {
      operationId: 'getTwitterTweetMedia', tags: [TAG],
      summary: L('Tweet media', 'Media del tweet'),
      description: L('Returns { media: [...] } attachments of the tweet.', 'Devuelve { media: [...] } adjuntos del tweet.'),
      parameters: [TWEET_ID],
      responses: { 200: ok('Media list.', 'Lista de media.'), ...TW_ERRORS },
      'x-sample': { path: '/v2/twitter/tweets/1993948815859040437/media' },
    },
  },
  '/v2/twitter/tweets/{id}/media/{number}': {
    get: {
      operationId: 'getTwitterTweetMediaItem', tags: [TAG],
      summary: L('Tweet media item', 'Elemento de media del tweet'),
      description: L('Returns { media: item|null } for the Nth media attachment.', 'Devuelve { media: item|null } para el N-ésimo adjunto de media.'),
      parameters: [TWEET_ID, pathParam('number', 'Media index (0-based).', 'Índice de media (base 0).', { type: 'integer', minimum: 0 })],
      responses: { 200: ok('Media item.', 'Elemento de media.'), ...TW_ERRORS },
      'x-sample': { path: '/v2/twitter/tweets/1993948815859040437/media/0' },
    },
  },
  '/v2/twitter/tweets/{id}/media/{number}/preview': {
    get: {
      operationId: 'getTwitterTweetMediaPreview', tags: [TAG],
      summary: L('Tweet media preview', 'Vista previa de media del tweet'),
      description: L('302 redirect to the media URL of the Nth attachment.', 'Redirección 302 a la URL de media del N-ésimo adjunto.'),
      parameters: [TWEET_ID, pathParam('number', 'Media index (0-based).', 'Índice de media (base 0).', { type: 'integer', minimum: 0 })],
      responses: { 302: redirectResp, ...TW_ERRORS },
    },
  },
};
