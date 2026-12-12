const { L, errors, pathParam, queryParam, ok } = require('../helpers');

const TAG = 'Peru – Bomberos';
const RANGE_PARAMS = [
  queryParam('rango', 'Time unit for `cantidad`.', 'Unidad de tiempo para `cantidad`.', { enum: ['horas', 'dias'], default: 'horas' }),
  queryParam('cantidad', `Amount (default ${'`'}${'24'}${'`'} hours; capped at 30 days or 720 hours).`, 'Cantidad (por defecto 24 horas; tope de 30 días o 720 horas).', { type: 'integer', minimum: 1 }),
];
const SRC = {
  en: 'Incident reports published by the CGBVP (Bomberos del Perú), refreshed periodically.',
  es: 'Reportes de incidentes publicados por el CGBVP (Bomberos del Perú), actualizados periódicamente.',
};

module.exports = {
  '/v2/peru/bomberos/incidentes': {
    get: {
      operationId: 'getPeruBomberosIncidentes', tags: [TAG],
      summary: L('Firefighter incidents', 'Incidentes de bomberos'),
      description: L(`Returns incidents (default: last 24 hours). ${SRC.en}`, `Devuelve incidentes (por defecto: últimas 24 horas). ${SRC.es}`),
      parameters: RANGE_PARAMS,
      responses: { 200: ok('Incidents list.', 'Lista de incidentes.'), ...errors([[500, 'Service temporarily unavailable.', 'Servicio no disponible temporalmente.']]) },
      'x-sample': { path: '/v2/peru/bomberos/incidentes' },
    },
  },
  '/v2/peru/bomberos/incidentes/distrito/{distrito}': {
    get: {
      operationId: 'getPeruBomberosIncidentesDistrito', tags: [TAG],
      summary: L('Incidents by district', 'Incidentes por distrito'),
      description: L(`Returns incidents filtered by district name. ${SRC.en}`, `Devuelve incidentes filtrados por nombre de distrito. ${SRC.es}`),
      parameters: [pathParam('distrito', 'District name (e.g. Lima).', 'Nombre del distrito (ej. Lima).')],
      responses: { 200: ok('Incidents list.', 'Lista de incidentes.'), ...errors([[500, 'Service temporarily unavailable.', 'Servicio no disponible temporalmente.']]) },
      'x-sample': { path: '/v2/peru/bomberos/incidentes/distrito/Lima' },
    },
  },
  '/v2/peru/bomberos/incidentes/status': {
    get: {
      operationId: 'getPeruBomberosIncidentesStatus', tags: [TAG],
      summary: L('Update status', 'Estado de actualización'),
      description: L('Returns the data refresh status.', 'Devuelve el estado de actualización de los datos.'),
      responses: { 200: ok('Status object.', 'Objeto de estado.') },
      'x-sample': { path: '/v2/peru/bomberos/incidentes/status' },
    },
  },
};
