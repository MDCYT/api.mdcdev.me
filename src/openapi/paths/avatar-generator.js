const { L, pathParam, queryParam } = require('../helpers');

const TAG = 'Avatar generator';

const PARAMS = [
  queryParam('size', 'Canvas size in px.', 'Tamaño del canvas en px.', { type: 'integer', minimum: 1, maximum: 1024, default: 120 }),
  queryParam('fontsize', 'Font size in px.', 'Tamaño de fuente en px.', { type: 'integer', minimum: 1, maximum: 512, default: 48 }),
  queryParam('fontcolor', 'Hex color without #.', 'Color hex sin #.', { pattern: '^[0-9A-Fa-f]{3,8}$' }),
  queryParam('backgroundcolor', 'Hex color without # (default: random).', 'Color hex sin # (por defecto: aleatorio).', { pattern: '^[0-9A-Fa-f]{3,8}$' }),
  queryParam('font', 'Registered font name (default: roboto).', 'Nombre de fuente registrada (por defecto: roboto).'),
];

const pngResp = { 'image/png': { schema: { type: 'string', format: 'binary' } } };

module.exports = {
  '/v2/avatar-generator/{text}': {
    get: {
      operationId: 'getAvatarGenerator',
      tags: [TAG],
      summary: L('Generate a PNG avatar', 'Generar un avatar PNG'),
      description: L('Returns an image/png avatar with the given initials/text. Generated images are retained for 30 days. Rate limit: 200 req / 15 min.', 'Devuelve un avatar image/png con las iniciales/texto indicado. Las imágenes generadas se conservan 30 días. Límite: 200 req / 15 min.'),
      parameters: [pathParam('text', 'Text/initials to render.', 'Texto/iniciales a renderizar.'), ...PARAMS],
      responses: { 200: { description: L('PNG image.', 'Imagen PNG.'), content: pngResp } },
    },
  },
  '/v1/avatar-generator/{text}': {
    get: {
      operationId: 'getAvatarGeneratorV1',
      tags: ['Discord (v1, legacy)'],
      deprecated: true,
      summary: L('Generate a PNG avatar (legacy)', 'Generar un avatar PNG (legacy)'),
      description: L('Legacy v1 endpoint — same generator. Use GET /v2/avatar-generator/{text}.', 'Endpoint v1 obsoleto — mismo generador. Usa GET /v2/avatar-generator/{text}.'),
      parameters: [pathParam('text', 'Text/initials to render.', 'Texto/iniciales a renderizar.'), ...PARAMS],
      responses: { 200: { description: L('PNG image.', 'Imagen PNG.'), content: pngResp } },
    },
  },
};
