const { L, errors, pathParam, queryParam, ok } = require('../helpers');

const TAG = 'Toyhouse';
const USERNAME = pathParam('username', 'Toyhouse username.', 'Nombre de usuario de Toyhouse.', { pattern: '^[A-Za-z0-9_.-]{1,40}$' });
const CHAR_ID = pathParam('id', 'Character numeric ID.', 'ID numérico del personaje.', { pattern: '^\\d{1,12}$' });
const PAGE = {
  name: 'page', in: 'query', required: false,
  schema: { type: 'integer', minimum: 1, maximum: 1000, default: 1 },
  description: L('Page number.', 'Número de página.'),
};
const TH_ERRORS = errors([
  [400, 'Invalid username, id, page or folder.', 'Usuario, id, página o carpeta inválidos.'],
  [404, 'Resource not found upstream.', 'Recurso no encontrado en el origen.'],
  [502, 'Upstream error (private/unavailable page, Cloudflare, malformed HTML).', 'Error del origen (página privada/no disponible, Cloudflare, HTML malformado).'],
  [503, 'TOYHOUSE_COOKIES not configured.', 'TOYHOUSE_COOKIES no configurado.'],
]);

const CAVEAT = {
  en: 'Data is scraped from toyhou.se with a server-side session cookie (TOYHOUSE_COOKIES); if unset, the route responds 503. Cached 6 h (profile: 36 h).',
  es: 'Los datos se extraen de toyhou.se con una cookie de sesión en el servidor (TOYHOUSE_COOKIES); si no está configurada, la ruta responde 503. Cache 6 h (perfil: 36 h).',
};

const userOp = (suffix, operationId, en, es, extra = {}, sample) => ({
  get: {
    operationId, tags: [TAG],
    summary: L(en, es),
    description: L(`${en}. ${CAVEAT.en}`, `${es}. ${CAVEAT.es}`),
    parameters: [USERNAME, ...(extra.parameters || [])],
    responses: { 200: ok(`${en}.`, `${es}.`), ...TH_ERRORS },
    'x-sample': { path: `/v2/toyhouse/users/mdc${suffix}` },
  },
});

module.exports = {
  '/v2/toyhouse/users/{username}': userOp('', 'getToyhouseUser',
    'User profile with characters, comments and latest bulletin', 'Perfil de usuario con personajes, comentarios y último boletín'),
  '/v2/toyhouse/users/{username}/characters': userOp('/characters', 'getToyhouseUserCharacters',
    'User characters (paginated, with folders)', 'Personajes del usuario (paginado, con carpetas)',
    { parameters: [PAGE, queryParam('folder', 'Folder ID or `all` (alphanumeric, max 20).', 'ID de carpeta o `all` (alfanumérico, máx. 20).', { pattern: '^[A-Za-z0-9]{1,20}$' })] }),
  '/v2/toyhouse/users/{username}/favorites': userOp('/favorites', 'getToyhouseUserFavorites',
    'User favorite characters (paginated)', 'Personajes favoritos del usuario (paginado)', { parameters: [PAGE] }),
  '/v2/toyhouse/users/{username}/stats': userOp('/stats', 'getToyhouseUserStats',
    'User stats (label/value pairs from the stats page)', 'Estadísticas del usuario (pares etiqueta/valor de la página de stats)'),
  '/v2/toyhouse/users/{username}/art': userOp('/art', 'getToyhouseUserArt',
    'User art gallery (paginated)', 'Galería de arte del usuario (paginado)', { parameters: [PAGE] }),
  '/v2/toyhouse/users/{username}/worlds': userOp('/worlds', 'getToyhouseUserWorlds',
    'User worlds', 'Mundos del usuario'),
  '/v2/toyhouse/users/{username}/comments': userOp('/comments', 'getToyhouseUserComments',
    'User comments (paginated)', 'Comentarios del usuario (paginado)', { parameters: [PAGE] }),
  '/v2/toyhouse/users/{username}/bulletins': userOp('/bulletins', 'getToyhouseUserBulletins',
    'User bulletins (paginated)', 'Boletines del usuario (paginado)', { parameters: [PAGE] }),
  '/v2/toyhouse/characters/{id}': {
    get: {
      operationId: 'getToyhouseCharacter', tags: [TAG],
      summary: L('Character profile', 'Perfil de personaje'),
      description: L(`Returns the character page: name, canonical URL, owner, creator, creation date, favorites, tags, stats, fields, profile content and gallery preview. ${CAVEAT.en}`, `Devuelve la página del personaje: nombre, URL canónica, dueño, creador, fecha de creación, favoritos, tags, stats, campos, contenido del perfil y vista previa de galería. ${CAVEAT.es}`),
      parameters: [CHAR_ID],
      responses: { 200: ok('Character object.', 'Objeto de personaje.'), ...TH_ERRORS },
      'x-sample': { path: '/v2/toyhouse/characters/27490633' },
    },
  },
  '/v2/toyhouse/characters/{id}/gallery': {
    get: {
      operationId: 'getToyhouseCharacterGallery', tags: [TAG],
      summary: L('Character gallery (paginated)', 'Galería del personaje (paginado)'),
      description: L(`Returns { id, page, totalPages, images }. ${CAVEAT.en}`, `Devuelve { id, page, totalPages, images }. ${CAVEAT.es}`),
      parameters: [CHAR_ID, PAGE],
      responses: { 200: ok('Gallery images.', 'Imágenes de la galería.'), ...TH_ERRORS },
      'x-sample': { path: '/v2/toyhouse/characters/27490633/gallery' },
    },
  },
  '/v2/toyhouse/characters/{id}/comments': {
    get: {
      operationId: 'getToyhouseCharacterComments', tags: [TAG],
      summary: L('Character comments (paginated)', 'Comentarios del personaje (paginado)'),
      description: L(`Returns { id, page, totalPages, comments }. ${CAVEAT.en}`, `Devuelve { id, page, totalPages, comments }. ${CAVEAT.es}`),
      parameters: [CHAR_ID, PAGE],
      responses: { 200: ok('Comments list.', 'Lista de comentarios.'), ...TH_ERRORS },
      'x-sample': { path: '/v2/toyhouse/characters/27490633/comments' },
    },
  },
};
