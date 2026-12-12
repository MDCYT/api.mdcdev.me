const { L, errors, pathParam, ok } = require('../helpers');

const TAG = 'SUNAT';

module.exports = {
  '/v2/sunat/ruc/{ruc}': {
    get: {
      operationId: 'getSunatRuc', tags: [TAG],
      summary: L('RUC lookup', 'Consulta de RUC'),
      description: L('Returns taxpayer data for a Peruvian RUC scraped from the SUNAT registry. **Currently degraded:** SUNAT fronts its site with Cloudflare and the scraper is blocked, so this route usually responds 502.', 'Devuelve datos del contribuyente para un RUC peruano extraídos del padrón de SUNAT. **Actualmente degradado:** SUNAT protege su sitio con Cloudflare y el scraper es bloqueado, por lo que la ruta suele responder 502.'),
      parameters: [pathParam('ruc', 'RUC number (11 digits).', 'Número de RUC (11 dígitos).', { pattern: '^\\d{11}$' })],
      responses: {
        200: ok('RUC taxpayer data.', 'Datos del contribuyente del RUC.'),
        ...errors([[400, 'Invalid RUC format.', 'Formato de RUC inválido.'], [502, 'SUNAT blocked/unreachable (Cloudflare).', 'SUNAT bloqueado/inalcanzable (Cloudflare).']]),
      },
      'x-example-source': 'fixture',
    },
  },
};
