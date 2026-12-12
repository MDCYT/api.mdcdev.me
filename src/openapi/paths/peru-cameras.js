const { L, errors, pathParam, ok } = require('../helpers');

const TAG = 'Peru – Cameras';

module.exports = {
  '/v2/peru/cameras': {
    get: {
      operationId: 'getPeruCameras', tags: [TAG],
      summary: L('Public camera list', 'Lista de cámaras públicas'),
      description: L('Returns the curated list of public traffic/security cameras in Peru with metadata (location, district, stream type). Operational status is refreshed periodically.', 'Devuelve la lista curada de cámaras públicas de tráfico/seguridad en Perú con metadatos (ubicación, distrito, tipo de stream). El estado operativo se actualiza periódicamente.'),
      responses: { 200: ok('Cameras list.', 'Lista de cámaras.') },
      'x-sample': { path: '/v2/peru/cameras' },
    },
  },
  '/v2/peru/cameras/{id}.m3u8': {
    get: {
      operationId: 'getPeruCameraStream', tags: [TAG],
      summary: L('Camera HLS stream', 'Stream HLS de la cámara'),
      description: L('Proxies the camera HLS playlist (application/vnd.apple.mpegurl). The `{id}` is the numeric camera id from GET /v2/peru/cameras.', 'Proxea la playlist HLS de la cámara (application/vnd.apple.mpegurl). `{id}` es el id numérico de cámara de GET /v2/peru/cameras.'),
      parameters: [pathParam('id', 'Camera ID.', 'ID de la cámara.', { pattern: '^\\d+$' })],
      responses: {
        200: { description: L('HLS playlist.', 'Playlist HLS.'), content: { 'application/vnd.apple.mpegurl': { schema: { type: 'string' } } } },
        ...errors([[404, 'Camera not found.', 'Cámara no encontrada.'], [502, 'Stream source error.', 'Error de la fuente del stream.']]),
      },
    },
  },
};
