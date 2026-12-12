const { L, errors, pathParam, queryParam, ok } = require('../helpers');

const TAG = 'Peru – INDECI';
const RANGE_PARAMS = [
  queryParam('rango', 'Time unit for `cantidad`.', 'Unidad de tiempo para `cantidad`.', { enum: ['horas', 'dias'], default: 'horas' }),
  queryParam('cantidad', 'Amount (default 24 hours; capped at 30 days or 720 hours).', 'Cantidad (por defecto 24 horas; tope de 30 días o 720 horas).', { type: 'integer', minimum: 1 }),
];
const SRC = {
  en: 'Data is fetched periodically from INDECI emergency feeds into a local database; responses are DB snapshots.',
  es: 'Los datos se obtienen periódicamente de los feeds de emergencias de INDECI a una base de datos local; las respuestas son snapshots de la BD.',
};

module.exports = {
  '/v2/peru/indeci/incidentes': {
    get: {
      operationId: 'getPeruIndeciIncidentes', tags: [TAG],
      summary: L('INDECI incidents', 'Incidentes de INDECI'),
      description: L(`Returns emergency incidents (default: last 24 hours). ${SRC.en}`, `Devuelve incidentes de emergencia (por defecto: últimas 24 horas). ${SRC.es}`),
      parameters: RANGE_PARAMS,
      responses: { 200: ok('Incidents list.', 'Lista de incidentes.'), ...errors([[500, 'Database unavailable.', 'Base de datos no disponible.']]) },
      'x-sample': { path: '/v2/peru/indeci/incidentes' },
    },
  },
  '/v2/peru/indeci/incidentes/distrito/{distrito}': {
    get: {
      operationId: 'getPeruIndeciIncidentesDistrito', tags: [TAG],
      summary: L('Incidents by district', 'Incidentes por distrito'),
      description: L(`Returns incidents filtered by district name. ${SRC.en}`, `Devuelve incidentes filtrados por nombre de distrito. ${SRC.es}`),
      parameters: [pathParam('distrito', 'District name (e.g. Lima).', 'Nombre del distrito (ej. Lima).')],
      responses: { 200: ok('Incidents list.', 'Lista de incidentes.'), ...errors([[500, 'Database unavailable.', 'Base de datos no disponible.']]) },
      'x-sample': { path: '/v2/peru/indeci/incidentes/distrito/Lima' },
    },
  },
  '/v2/peru/indeci/incidentes/status': {
    get: {
      operationId: 'getPeruIndeciIncidentesStatus', tags: [TAG],
      summary: L('Update status', 'Estado de actualización'),
      description: L('Returns the background-update status.', 'Devuelve el estado de las actualizaciones en segundo plano.'),
      responses: { 200: ok('Status object.', 'Objeto de estado.') },
      'x-sample': { path: '/v2/peru/indeci/incidentes/status' },
    },
  },
  '/v2/peru/indeci/incidentes/deduplicate': {
    post: {
      operationId: 'postPeruIndeciDeduplicate', tags: [TAG],
      summary: L('Deduplicate incidents (admin)', 'Deduplicar incidentes (admin)'),
      description: L('Admin: removes duplicate INDECI records from the database. Requires the x-api-key header.', 'Admin: elimina registros duplicados de INDECI de la base de datos. Requiere la cabecera x-api-key.'),
      security: [{ ApiKey: [] }],
      responses: {
        200: ok('Deduplication result.', 'Resultado de la deduplicación.'),
        ...errors([[401, 'Missing or invalid API key (code 10003).', 'Clave de API ausente o inválida (código 10003).'], [500, 'Database unavailable.', 'Base de datos no disponible.']]),
      },
    },
  },
};
