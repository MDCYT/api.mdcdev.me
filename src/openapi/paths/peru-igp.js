const { L, errors, pathParam, queryParam, ok } = require('../helpers');

const TAG = 'Peru – IGP';
const SRC = {
  en: 'Earthquakes are scraped from the IGP website into a local database by a background job; responses are DB snapshots.',
  es: 'Los sismos se extraen del sitio web del IGP a una base de datos local mediante un trabajo en segundo plano; las respuestas son snapshots de la BD.',
};

module.exports = {
  '/v2/peru/igp/earthquakes': {
    get: {
      operationId: 'getPeruIgpEarthquakes', tags: [TAG],
      summary: L('Recent earthquakes', 'Sismos recientes'),
      description: L(`Returns registered earthquakes (default: last 24 hours). ${SRC.en}`, `Devuelve sismos registrados (por defecto: últimas 24 horas). ${SRC.es}`),
      parameters: [
        queryParam('rango', 'Time unit for `cantidad`.', 'Unidad de tiempo para `cantidad`.', { enum: ['horas', 'dias'], default: 'horas' }),
        queryParam('cantidad', 'Amount (default 24; capped at 30 days or 720 hours).', 'Cantidad (por defecto 24; tope de 30 días o 720 horas).', { type: 'integer', minimum: 1 }),
        queryParam('magnitud_minima', 'Minimum magnitude filter.', 'Filtro de magnitud mínima.', { type: 'number' }),
      ],
      responses: { 200: ok('Earthquakes list with range description.', 'Lista de sismos con descripción del rango.'), ...errors([[500, 'Database unavailable.', 'Base de datos no disponible.']]) },
      'x-sample': { path: '/v2/peru/igp/earthquakes' },
    },
  },
  '/v2/peru/igp/earthquakes/latest': {
    get: {
      operationId: 'getPeruIgpEarthquakesLatest', tags: [TAG],
      summary: L('Latest earthquake', 'Último sismo'),
      description: L(`Returns the most recent registered earthquake. ${SRC.en}`, `Devuelve el sismo registrado más reciente. ${SRC.es}`),
      responses: { 200: ok('Latest earthquake.', 'Último sismo.'), ...errors([[500, 'Database unavailable.', 'Base de datos no disponible.']]) },
      'x-sample': { path: '/v2/peru/igp/earthquakes/latest' },
    },
  },
  '/v2/peru/igp/earthquakes/significant': {
    get: {
      operationId: 'getPeruIgpEarthquakesSignificant', tags: [TAG],
      summary: L('Significant earthquakes', 'Sismos significativos'),
      description: L(`Returns earthquakes with magnitude >= magnitud_minima in the last 24 h. ${SRC.en}`, `Devuelve sismos con magnitud >= magnitud_minima en las últimas 24 h. ${SRC.es}`),
      parameters: [queryParam('magnitud_minima', 'Minimum magnitude.', 'Magnitud mínima.', { type: 'number', default: 4.0 })],
      responses: { 200: ok('Significant earthquakes.', 'Sismos significativos.'), ...errors([[500, 'Database unavailable.', 'Base de datos no disponible.']]) },
      'x-sample': { path: '/v2/peru/igp/earthquakes/significant' },
    },
  },
  '/v2/peru/igp/earthquakes/{code}': {
    get: {
      operationId: 'getPeruIgpEarthquakeByCode', tags: [TAG],
      summary: L('Earthquake by code', 'Sismo por código'),
      description: L(`Returns details of a specific earthquake by its code (e.g. 2026-0100). ${SRC.en}`, `Devuelve los detalles de un sismo específico por su código (ej. 2026-0100). ${SRC.es}`),
      parameters: [pathParam('code', 'IGP earthquake code.', 'Código del sismo IGP.')],
      responses: { 200: ok('Earthquake detail.', 'Detalle del sismo.'), ...errors([[404, 'Earthquake not found.', 'Sismo no encontrado.'], [500, 'Database unavailable.', 'Base de datos no disponible.']]) },
      'x-sample': { path: '/v2/peru/igp/earthquakes/2026-0100' },
    },
  },
  '/v2/peru/igp/earthquakes/reference/{reference}': {
    get: {
      operationId: 'getPeruIgpEarthquakesByReference', tags: [TAG],
      summary: L('Earthquakes by reference', 'Sismos por referencia'),
      description: L(`Returns earthquakes near a reference/region name (default: last 72 h). ${SRC.en}`, `Devuelve sismos cercanos a un nombre de referencia/región (por defecto: últimas 72 h). ${SRC.es}`),
      parameters: [pathParam('reference', 'Reference or region name (e.g. Lima).', 'Nombre de referencia o región (ej. Lima).'),
        queryParam('horas', 'Search window in hours.', 'Ventana de búsqueda en horas.', { type: 'integer', minimum: 1, default: 72 })],
      responses: { 200: ok('Earthquakes list.', 'Lista de sismos.'), ...errors([[500, 'Database unavailable.', 'Base de datos no disponible.']]) },
      'x-sample': { path: '/v2/peru/igp/earthquakes/reference/Lima' },
    },
  },
  '/v2/peru/igp/earthquakes/update': {
    post: {
      operationId: 'postPeruIgpEarthquakesUpdate', tags: [TAG],
      summary: L('Force update (admin)', 'Forzar actualización (admin)'),
      description: L('Admin: triggers a manual refresh of earthquake data from the IGP. Requires the x-api-key header.', 'Admin: dispara una actualización manual de los sismos desde el IGP. Requiere la cabecera x-api-key.'),
      security: [{ ApiKey: [] }],
      responses: {
        200: ok('Update result.', 'Resultado de la actualización.'),
        ...errors([[401, 'Missing or invalid API key (code 10003).', 'Clave de API ausente o inválida (código 10003).'], [500, 'Update failed.', 'Actualización fallida.']]),
      },
    },
  },
  '/v2/peru/igp/status': {
    get: {
      operationId: 'getPeruIgpStatus', tags: [TAG],
      summary: L('Update status', 'Estado de actualización'),
      description: L('Returns the background-update status (last run, interval, errors).', 'Devuelve el estado de las actualizaciones en segundo plano (última ejecución, intervalo, errores).'),
      responses: { 200: ok('Status object.', 'Objeto de estado.') },
      'x-sample': { path: '/v2/peru/igp/status' },
    },
  },
};
