const { L, errors, queryParam, ok } = require('../helpers');

const TAG = 'Peru – Holidays';
const NOTE = {
  en: 'Pure local computation (16 fixed/movable national holidays; movable Easter dates via the Meeus/Jones/Butcher algorithm). Ad-hoc "días no laborables" decreed by the government are NOT included.',
  es: 'Cómputo puramente local (16 feriados nacionales fijos/móviles; fechas móviles de Semana Santa vía el algoritmo de Meeus/Jones/Butcher). Los "días no laborables" ad-hoc decretados por el gobierno NO se incluyen.',
};

module.exports = {
  '/v2/peru/feriados': {
    get: {
      operationId: 'getPeruFeriados', tags: [TAG],
      summary: L('National holidays', 'Feriados nacionales'),
      description: L(`Returns { year, holidays: [{ date, name, weekday }] } sorted by date (weekday in Spanish). ${NOTE.en}`, `Devuelve { year, holidays: [{ date, name, weekday }] } ordenado por fecha (weekday en español). ${NOTE.es}`),
      parameters: [queryParam('year', 'Year (2024..current+10; default: current year in America/Lima).', 'Año (2024..actual+10; por defecto: año actual en America/Lima).', { type: 'integer', minimum: 2024 })],
      responses: { 200: ok('Holidays list.', 'Lista de feriados.'), ...errors([[400, 'Invalid or out-of-range year.', 'Año inválido o fuera de rango.']]) },
      'x-sample': { path: '/v2/peru/feriados' },
    },
  },
  '/v2/peru/feriados/next': {
    get: {
      operationId: 'getPeruFeriadosNext', tags: [TAG],
      summary: L('Next holiday', 'Próximo feriado'),
      description: L(`Returns { date, name, weekday, daysUntil } for the next holiday on/after today (America/Lima), rolling into next year after Dec 25. ${NOTE.en}`, `Devuelve { date, name, weekday, daysUntil } del próximo feriado a partir de hoy (America/Lima), pasando al año siguiente después del 25 de diciembre. ${NOTE.es}`),
      responses: { 200: ok('Next holiday.', 'Próximo feriado.'), ...errors([[404, 'No upcoming holiday found.', 'No se encontró próximo feriado.']]) },
      'x-sample': { path: '/v2/peru/feriados/next' },
    },
  },
};
