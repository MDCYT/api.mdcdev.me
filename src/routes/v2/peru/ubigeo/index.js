const { Router } = require('express');
const router = Router();

const RateLimit = require('../../../../utils/rate-limit');
const { statusCodeHandler } = require('../../../../utils/status-code-handler');
const { responseHandler } = require('../../../../utils/utils');
const data = require('../../../../data/ubigeo.json');

const departamentosLimit = RateLimit(15, 50, 'v2-peru-ubigeo-departamentos');
const provinciasLimit = RateLimit(15, 50, 'v2-peru-ubigeo-provincias');
const distritosLimit = RateLimit(15, 50, 'v2-peru-ubigeo-distritos');
const searchLimit = RateLimit(15, 50, 'v2-peru-ubigeo-search');
const codeLimit = RateLimit(15, 50, 'v2-peru-ubigeo-code');

const SEARCH_MAX = 50;

const departamentoByCode = new Map(data.departamentos.map((d) => [d.code, d]));
const provinciaByCode = new Map(data.provincias.map((p) => [p.code, p]));
const distritoByCode = new Map(data.distritos.map((d) => [d.code, d]));

const normalize = (s) => s
  .normalize('NFD')
  .replace(/[̀-ͯ]/g, '')
  .toLowerCase();

const searchIndex = [
  ...data.departamentos.map((d) => ({ type: 'departamento', code: d.code, name: d.name, key: normalize(d.name) })),
  ...data.provincias.map((p) => ({ type: 'provincia', code: p.code, name: p.name, departamento: p.departamento, key: normalize(p.name) })),
  ...data.distritos.map((d) => ({ type: 'distrito', code: d.code, name: d.name, provincia: d.provincia, departamento: d.departamento, key: normalize(d.name) })),
];

function pathFor(entry) {
  const dep = departamentoByCode.get(entry.departamento || entry.code);
  const prov = entry.provincia ? provinciaByCode.get(entry.provincia) : null;
  const parts = [];
  if (dep) parts.push(dep.name);
  if (prov) parts.push(prov.name);
  if (entry.type === 'distrito' || !dep) parts.push(entry.name);
  return parts.join(' / ');
}

/**
 * GET /v2/peru/ubigeo/departamentos
 */
router.get('/departamentos', departamentosLimit, (req, res) => {
  return responseHandler(req.headers.accept, res, { departamentos: data.departamentos }, 'departamentos');
});

/**
 * GET /v2/peru/ubigeo/departamentos/:code/provincias
 */
router.get('/departamentos/:code/provincias', provinciasLimit, (req, res) => {
  const { code } = req.params;
  if (!/^\d{2}$/.test(code)) return statusCodeHandler({ statusCode: 400 }, res);
  const departamento = departamentoByCode.get(code);
  if (!departamento) return statusCodeHandler({ statusCode: 404 }, res);
  const provincias = data.provincias.filter((p) => p.departamento === code);
  return responseHandler(req.headers.accept, res, { departamento, provincias }, 'provincias');
});

/**
 * GET /v2/peru/ubigeo/provincias/:code/distritos
 */
router.get('/provincias/:code/distritos', distritosLimit, (req, res) => {
  const { code } = req.params;
  if (!/^\d{4}$/.test(code)) return statusCodeHandler({ statusCode: 400 }, res);
  const provincia = provinciaByCode.get(code);
  if (!provincia) return statusCodeHandler({ statusCode: 404 }, res);
  const distritos = data.distritos.filter((d) => d.provincia === code);
  return responseHandler(req.headers.accept, res, { provincia, distritos }, 'distritos');
});

/**
 * GET /v2/peru/ubigeo/search?q=
 * Busqueda por nombre (minimo 2 caracteres, insensible a acentos, max 50)
 */
router.get('/search', searchLimit, (req, res) => {
  const q = req.query.q;
  if (typeof q !== 'string' || q.trim().length < 2) {
    return statusCodeHandler({ statusCode: 400 }, res);
  }
  const needle = normalize(q.trim());
  const results = [];
  for (const entry of searchIndex) {
    if (entry.key.includes(needle)) {
      results.push({
        code: entry.code,
        name: entry.name,
        type: entry.type,
        path: pathFor(entry),
      });
      if (results.length >= SEARCH_MAX) break;
    }
  }
  return responseHandler(req.headers.accept, res, { query: q.trim(), results }, 'results');
});

/**
 * GET /v2/peru/ubigeo/:code
 * Codigo ubigeo INEI de 2 (departamento), 4 (provincia) o 6 (distrito) digitos
 */
router.get('/:code', codeLimit, (req, res) => {
  const { code } = req.params;
  if (!/^\d+$/.test(code) || ![2, 4, 6].includes(code.length)) {
    return statusCodeHandler({ statusCode: 400 }, res);
  }

  if (code.length === 2) {
    const departamento = departamentoByCode.get(code);
    if (!departamento) return statusCodeHandler({ statusCode: 404 }, res);
    return responseHandler(req.headers.accept, res, {
      code: departamento.code,
      name: departamento.name,
      type: 'departamento',
      departamento: { code: departamento.code, name: departamento.name },
      provincia: null,
    }, 'ubigeo');
  }

  if (code.length === 4) {
    const provincia = provinciaByCode.get(code);
    if (!provincia) return statusCodeHandler({ statusCode: 404 }, res);
    const dep = departamentoByCode.get(provincia.departamento);
    return responseHandler(req.headers.accept, res, {
      code: provincia.code,
      name: provincia.name,
      type: 'provincia',
      departamento: dep ? { code: dep.code, name: dep.name } : null,
      provincia: { code: provincia.code, name: provincia.name },
    }, 'ubigeo');
  }

  const distrito = distritoByCode.get(code);
  if (!distrito) return statusCodeHandler({ statusCode: 404 }, res);
  const dep = departamentoByCode.get(distrito.departamento);
  const prov = provinciaByCode.get(distrito.provincia);
  return responseHandler(req.headers.accept, res, {
    code: distrito.code,
    name: distrito.name,
    type: 'distrito',
    departamento: dep ? { code: dep.code, name: dep.name } : null,
    provincia: prov ? { code: prov.code, name: prov.name } : null,
  }, 'ubigeo');
});

module.exports = router;
