const { L, errors, queryParam, ok } = require('../helpers');

const TAG = 'Peru – INEI';
const SRC = {
  en: 'Crime statistics published by INEI, refreshed periodically.',
  es: 'Estadísticas de criminalidad publicadas por el INEI, actualizadas periódicamente.',
};
const GEO = [
  queryParam('dept_code', 'Department ubigeo code (2 digits).', 'Código ubigeo de departamento (2 dígitos).', { pattern: '^\\d{2}$' }),
  queryParam('prov_code', 'Province ubigeo code (4 digits).', 'Código ubigeo de provincia (4 dígitos).', { pattern: '^\\d{4}$' }),
  queryParam('dist_code', 'District ubigeo code (6 digits).', 'Código ubigeo de distrito (6 dígitos).', { pattern: '^\\d{6}$' }),
];

module.exports = {
  '/v2/peru/inei/criminals': {
    get: {
      operationId: 'getPeruIneiCriminals', tags: [TAG],
      summary: L('Crime points', 'Puntos de criminalidad'),
      description: L(`Returns crime points with pagination and filters. ${SRC.en}`, `Devuelve puntos de criminalidad con paginación y filtros. ${SRC.es}`),
      parameters: [
        queryParam('limit', 'Max items (capped at 1000).', 'Máximo de elementos (tope 1000).', { type: 'integer', minimum: 1, maximum: 1000, default: 100 }),
        queryParam('offset', 'Result offset.', 'Desplazamiento de resultados.', { type: 'integer', minimum: 0, default: 0 }),
        queryParam('crime_type', 'Crime type filter (see /types).', 'Filtro de tipo de delito (ver /types).'),
        queryParam('ubigeo', 'Full ubigeo code.', 'Código ubigeo completo.'),
        queryParam('min_lat', 'Bounding box south.', 'Caja sur (latitud mínima).', { type: 'number' }),
        queryParam('max_lat', 'Bounding box north.', 'Caja norte (latitud máxima).', { type: 'number' }),
        queryParam('min_lon', 'Bounding box west.', 'Caja oeste (longitud mínima).', { type: 'number' }),
        queryParam('max_lon', 'Bounding box east.', 'Caja este (longitud máxima).', { type: 'number' }),
        ...GEO,
      ],
      responses: { 200: ok('Crime points list.', 'Lista de puntos de criminalidad.'), ...errors([[500, 'Service temporarily unavailable.', 'Servicio no disponible temporalmente.']]) },
      'x-sample': { path: '/v2/peru/inei/criminals?limit=3' },
    },
  },
  '/v2/peru/inei/criminals/stats': {
    get: {
      operationId: 'getPeruIneiCriminalsStats', tags: [TAG],
      summary: L('Crime statistics', 'Estadísticas de criminalidad'),
      description: L(`Returns aggregated counts (by type, department, etc.). ${SRC.en}`, `Devuelve conteos agregados (por tipo, departamento, etc.). ${SRC.es}`),
      responses: { 200: ok('Statistics object.', 'Objeto de estadísticas.'), ...errors([[500, 'Service temporarily unavailable.', 'Servicio no disponible temporalmente.']]) },
      'x-sample': { path: '/v2/peru/inei/criminals/stats' },
    },
  },
  '/v2/peru/inei/criminals/types': {
    get: {
      operationId: 'getPeruIneiCriminalsTypes', tags: [TAG],
      summary: L('Crime types', 'Tipos de delito'),
      description: L(`Returns the list of available crime types. ${SRC.en}`, `Devuelve la lista de tipos de delito disponibles. ${SRC.es}`),
      responses: { 200: ok('Types list.', 'Lista de tipos.'), ...errors([[500, 'Service temporarily unavailable.', 'Servicio no disponible temporalmente.']]) },
      'x-sample': { path: '/v2/peru/inei/criminals/types' },
    },
  },
  '/v2/peru/inei/criminals/heatmap': {
    get: {
      operationId: 'getPeruIneiCriminalsHeatmap', tags: [TAG],
      summary: L('Heatmap data', 'Datos de mapa de calor'),
      description: L(`Returns lat/lon/intensity triples for heat maps. ${SRC.en}`, `Devuelve ternas lat/lon/intensidad para mapas de calor. ${SRC.es}`),
      parameters: GEO,
      responses: { 200: ok('Heatmap points.', 'Puntos del mapa de calor.'), ...errors([[500, 'Service temporarily unavailable.', 'Servicio no disponible temporalmente.']]) },
      'x-sample': { path: '/v2/peru/inei/criminals/heatmap' },
    },
  },
  '/v2/peru/inei/criminals/by-location': {
    get: {
      operationId: 'getPeruIneiCriminalsByLocation', tags: [TAG],
      summary: L('Crimes by location', 'Crimen por ubicación'),
      description: L(`Returns crimes filtered by ubigeo codes. ${SRC.en}`, `Devuelve crímenes filtrados por códigos ubigeo. ${SRC.es}`),
      parameters: [...GEO, queryParam('limit', 'Max items.', 'Máximo de elementos.', { type: 'integer', minimum: 1, default: 100 })],
      responses: { 200: ok('Crimes list.', 'Lista de crímenes.'), ...errors([[500, 'Service temporarily unavailable.', 'Servicio no disponible temporalmente.']]) },
      'x-sample': { path: '/v2/peru/inei/criminals/by-location?dept_code=15&limit=3' },
    },
  },
};
