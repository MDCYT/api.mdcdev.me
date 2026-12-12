const { Router } = require('express');
const router = Router();

const RateLimit = require('../../../../utils/rate-limit');
const { statusCodeHandler } = require('../../../../utils/status-code-handler');
const { responseHandler } = require('../../../../utils/utils');

const feriadosLimit = RateLimit(15, 50, 'v2-peru-feriados');
const feriadosNextLimit = RateLimit(15, 50, 'v2-peru-feriados-next');

const MIN_YEAR = 2024;

// Algoritmo de Meeus/Jones/Butcher para el Domingo de Pascua (calendario gregoriano)
function easterSunday(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return { month, day };
}

const FIXED_HOLIDAYS = [
  { month: 1, day: 1, name: 'Año Nuevo' },
  { month: 5, day: 1, name: 'Día del Trabajo' },
  { month: 6, day: 7, name: 'Batalla de Arica y Día de la Bandera' },
  { month: 6, day: 29, name: 'San Pedro y San Pablo' },
  { month: 7, day: 23, name: 'Día de la Fuerza Aérea del Perú' },
  { month: 7, day: 28, name: 'Fiestas Patrias' },
  { month: 7, day: 29, name: 'Fiestas Patrias' },
  { month: 8, day: 6, name: 'Batalla de Junín' },
  { month: 8, day: 30, name: 'Santa Rosa de Lima' },
  { month: 10, day: 8, name: 'Combate de Angamos' },
  { month: 11, day: 1, name: 'Día de Todos los Santos' },
  { month: 12, day: 8, name: 'Inmaculada Concepción' },
  { month: 12, day: 9, name: 'Batalla de Ayacucho' },
  { month: 12, day: 25, name: 'Navidad' },
];

function pad(n) {
  return String(n).padStart(2, '0');
}

function toDateString(year, month, day) {
  return `${year}-${pad(month)}-${pad(day)}`;
}

function shiftDate(year, month, day, offset) {
  const d = new Date(Date.UTC(year, month - 1, day + offset));
  return { month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

function weekdayName(dateString) {
  const [y, m, d] = dateString.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d))
    .toLocaleDateString('es-ES', { weekday: 'long', timeZone: 'UTC' })
    .toLowerCase();
}

function holidaysForYear(year) {
  const easter = easterSunday(year);
  const jueves = shiftDate(year, easter.month, easter.day, -3);
  const viernes = shiftDate(year, easter.month, easter.day, -2);

  const list = [
    { date: toDateString(year, jueves.month, jueves.day), name: 'Jueves Santo' },
    { date: toDateString(year, viernes.month, viernes.day), name: 'Viernes Santo' },
    ...FIXED_HOLIDAYS.map((h) => ({ date: toDateString(year, h.month, h.day), name: h.name })),
  ];

  return list
    .map((h) => ({ ...h, weekday: weekdayName(h.date) }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

function todayLima() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function currentYearLima() {
  return Number(todayLima().slice(0, 4));
}

/**
 * GET /v2/peru/feriados
 * Feriados nacionales del Peru (Ley). No incluye "dias no laborables"
 * decretados ad-hoc por el gobierno. ?year= (2024 <= year <= actual + 10)
 */
router.get('/', feriadosLimit, (req, res) => {
  const currentYear = currentYearLima();
  let year = currentYear;

  if (req.query.year !== undefined) {
    if (!/^\d{4}$/.test(req.query.year)) {
      return statusCodeHandler({ statusCode: 400 }, res);
    }
    year = Number(req.query.year);
    if (year < MIN_YEAR || year > currentYear + 10) {
      return statusCodeHandler({ statusCode: 400 }, res);
    }
  }

  const holidays = holidaysForYear(year);
  return responseHandler(req.headers.accept, res, { year, holidays }, 'feriados');
});

/**
 * GET /v2/peru/feriados/next
 * Proximo feriado a partir de hoy (hora de Lima)
 */
router.get('/next', feriadosNextLimit, (req, res) => {
  const today = todayLima();
  const year = Number(today.slice(0, 4));

  for (const y of [year, year + 1]) {
    const next = holidaysForYear(y).find((h) => h.date >= today);
    if (next) {
      const daysUntil = Math.round(
        (Date.parse(`${next.date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000,
      );
      return responseHandler(req.headers.accept, res, { ...next, daysUntil }, 'feriado');
    }
  }

  return statusCodeHandler({ statusCode: 404 }, res);
});

module.exports = router;
