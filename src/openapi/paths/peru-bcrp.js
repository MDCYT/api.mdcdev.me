const { L, errors, pathParam, queryParam, ok } = require('../helpers');

const TAG = 'Peru – BCRP';

module.exports = {
  '/v2/peru/bcrp/exchange-rate': {
    get: {
      operationId: 'getPeruBcrpExchangeRate', tags: [TAG],
      summary: L('USD exchange rate (SBS)', 'Tipo de cambio USD (SBS)'),
      description: L('Returns the bank-system USD exchange rate (compra/venta) from the official BCRP series PD04639PD/PD04640PD. Without query params, returns the latest date with both values from the last 15 days; with ?from&to, returns the daily rates in range. Data is refreshed at most every 1 h.', 'Devuelve el tipo de cambio USD del sistema bancario (compra/venta) de las series oficiales BCRP PD04639PD/PD04640PD. Sin parámetros, devuelve la última fecha con ambos valores de los últimos 15 días; con ?from&to, devuelve las tasas diarias del rango. Los datos se actualizan como máximo cada 1 h.'),
      parameters: [
        queryParam('from', 'Range start (YYYY-MM-DD); both `from` and `to` required together.', 'Inicio del rango (YYYY-MM-DD); `from` y `to` se requieren juntos.', { pattern: '^\\d{4}-\\d{2}-\\d{2}$' }),
        queryParam('to', 'Range end (YYYY-MM-DD); max range 366 days, from <= to.', 'Fin del rango (YYYY-MM-DD); rango máx. 366 días, from <= to.', { pattern: '^\\d{4}-\\d{2}-\\d{2}$' }),
      ],
      responses: {
        200: ok('Latest rate or rate list.', 'Última tasa o lista de tasas.'),
        ...errors([[400, 'Missing/invalid range (formats, order, or >366 days).', 'Rango ausente/inválido (formato, orden o >366 días).'], [502, 'BCRP data source error.', 'Error de la fuente de datos BCRP.']]),
      },
      'x-sample': { path: '/v2/peru/bcrp/exchange-rate' },
    },
  },
  '/v2/peru/bcrp/series/{code}': {
    get: {
      operationId: 'getPeruBcrpSeries', tags: [TAG],
      summary: L('BCRP data series', 'Serie de datos BCRP'),
      description: L('Returns a BCRPData series { code, title, name, data: [{ period, label, value }] } — periods normalized to ISO-ish (YYYY-MM-DD/YYYY-MM/YYYY-Qn/YYYY), `n.d.` values become null. Data is refreshed at most every 1 h.', 'Devuelve una serie de BCRPData { code, title, name, data: [{ period, label, value }] } — periodos normalizados a ISO (YYYY-MM-DD/YYYY-MM/YYYY-Qn/YYYY), los valores `n.d.` se convierten en null. Los datos se actualizan como máximo cada 1 h.'),
      parameters: [
        pathParam('code', 'BCRP series code (5-15 uppercase alphanumerics).', 'Código de serie BCRP (5-15 alfanuméricos en mayúscula).', { pattern: '^[A-Z0-9]{5,15}$' }),
        queryParam('from', 'Range start matching the series frequency (YYYY-MM-DD, YYYY-MM or YYYY); both `from` and `to` required together.', 'Inicio del rango según la frecuencia de la serie (YYYY-MM-DD, YYYY-MM o YYYY); `from` y `to` se requieren juntos.'),
        queryParam('to', 'Range end, same format as `from`.', 'Fin del rango, mismo formato que `from`.'),
      ],
      responses: {
        200: ok('Series data.', 'Datos de la serie.'),
        ...errors([[400, 'Invalid code or range format.', 'Código o formato de rango inválido.'], [404, 'Unknown series code.', 'Código de serie desconocido.'], [502, 'BCRP data source error.', 'Error de la fuente de datos BCRP.']]),
      },
      'x-sample': { path: '/v2/peru/bcrp/series/PD04639PD?from=2026-12-01&to=2026-12-10' },
    },
  },
};
