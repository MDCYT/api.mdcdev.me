const { L, errors, pathParam, ok } = require('../helpers');

const TAG = 'SUNAT';

module.exports = {
  '/v2/sunat/ruc/{ruc}': {
    get: {
      operationId: 'getSunatRuc', tags: [TAG],
      summary: L('RUC lookup', 'Consulta de RUC'),
      description: L('Returns taxpayer data for a Peruvian RUC from the SUNAT registry. This endpoint may be temporarily unavailable.', 'Devuelve datos del contribuyente para un RUC peruano del padrón de SUNAT. Este endpoint puede no estar disponible temporalmente.'),
      parameters: [pathParam('ruc', 'RUC number (11 digits).', 'Número de RUC (11 dígitos).', { pattern: '^\\d{11}$' })],
      responses: {
        200: ok('RUC taxpayer data.', 'Datos del contribuyente del RUC.'),
        ...errors([[400, 'Invalid RUC format.', 'Formato de RUC inválido.'], [503, 'Service temporarily unavailable.', 'Servicio no disponible temporalmente.']]),
      },
      'x-example-source': 'fixture',
    },
  },
};
