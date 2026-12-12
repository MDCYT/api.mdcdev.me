require('./helpers/setup');
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { createApp, getRouteRegistry } = require('../src/app');
const { buildSpec, getRawPaths } = require('../src/openapi');

// RegExp route layers cannot be mapped automatically — every regex route must be
// listed here (keyed by mount prefix + '|' + regex source) with the documented
// public path(s) it covers. A new regex route fails the test until mapped.
const REGEX_ROUTE_MAP = {
  '/v2/discord/users|\\/(\\d+)\\/avatar(?:\\.(\\w+))?$': ['/v2/discord/users/{id}/avatar'],
  '/v2/discord/users|\\/(\\d+)\\/banner(?:\\.(\\w+))?$': ['/v2/discord/users/{id}/banner'],
  '/v2/discord/users|\\/(\\d+)\\/(?:avatar-decoration|avatardecoration|avatar-decorator|avatardecorator)(?:\\.(\\w+))?$': ['/v2/discord/users/{id}/avatar-decoration'],
  '/v2/discord/users|\\/(\\d+)\\/(?:clan-badge|clanbadge)(?:\\.(\\w+))?$': ['/v2/discord/users/{id}/clan-badge'],
  '/v2/github/users|\\/(.*?)(?:\\/repos|\\/repositories)': ['/v2/github/users/{username}/repos', '/v2/github/users/{username}/repositories'],
  '/v2/github/users|\\/(.*?)(?:\\/orgs|\\/organizations)': ['/v2/github/users/{username}/orgs', '/v2/github/users/{username}/organizations'],
};

const normalizeStringPath = (prefix, path) => {
  let p = `${prefix}${path}`;
  p = p.replace(/\{:[^}]+\}/g, ''); // Express 5 optional segment {:ext}
  p = p.replace(/:([A-Za-z0-9_]+)/g, '{$1}');
  if (p.length > 1 && p.endsWith('/')) p = p.slice(0, -1);
  return p;
};

function collectAppRoutes() {
  const app = createApp();
  const routes = new Set(); // "METHOD /path"
  const addRoute = (path, methods, docPaths) => {
    const paths = docPaths || [normalizeStringPath('', path)];
    for (const p of paths) {
      for (const m of methods) {
        if (m === '_all' || m === 'head') continue;
        routes.add(`${m.toUpperCase()} ${p}`);
      }
    }
  };

  for (const { prefix, router } of getRouteRegistry()) {
    assert.ok(router && Array.isArray(router.stack), `mounted router at ${prefix} has no stack`);
    for (const layer of router.stack) {
      if (!layer.route) continue;
      const methods = Object.keys(layer.route.methods);
      const path = layer.route.path;
      if (path instanceof RegExp) {
        const key = `${prefix}|${path.source}`;
        const mapped = REGEX_ROUTE_MAP[key];
        assert.ok(mapped, `RegExp route ${key} is not in REGEX_ROUTE_MAP (test/openapi.test.js)`);
        addRoute('', methods, mapped);
      } else {
        const rawPaths = Array.isArray(path) ? path : [path];
        for (const rp of rawPaths) addRoute(`${prefix}${rp}`, methods);
      }
    }
  }
  for (const layer of app.router.stack) {
    if (!layer.route) continue;
    addRoute(layer.route.path, Object.keys(layer.route.methods));
  }
  return routes;
}

const specPaths = () => {
  // raw paths include 'x-internal' ops — those still count as documented
  const set = new Set();
  for (const [p, item] of Object.entries(getRawPaths())) {
    for (const m of Object.keys(item)) {
      if (['get', 'post', 'put', 'patch', 'delete'].includes(m)) set.add(`${m.toUpperCase()} ${p}`);
    }
  }
  return set;
};

describe('OpenAPI coverage', () => {
  it('every registered app route is documented, and every documented route exists', () => {
    const appRoutes = collectAppRoutes();
    const docRoutes = specPaths();
    const missing = [...appRoutes].filter((r) => !docRoutes.has(r));
    const stale = [...docRoutes].filter((r) => !appRoutes.has(r));
    assert.deepEqual(missing, [], `undocumented routes: ${missing.join(', ')}`);
    assert.deepEqual(stale, [], `documented but not registered: ${stale.join(', ')}`);
  });
});

describe('OpenAPI structure', () => {
  const en = buildSpec('en');
  const es = buildSpec('es');

  it('has openapi 3.1, info, servers and all tags', () => {
    assert.equal(en.openapi, '3.1.0');
    assert.ok(en.info.title && en.info.version && en.info.description);
    assert.deepEqual(en.servers, [{ url: 'https://api.mdcdev.me' }]);
    assert.ok(en.tags.length >= 15);
    assert.ok(Array.isArray(en['x-response-formats']) && en['x-response-formats'].length >= 4);
    assert.ok(en['x-response-formats'].some((f) => f.default === true && f.name === 'JSON'));
  });

  it('every tag has x-displayName and a unique x-slug; x-error-codes is present', () => {
    const slugs = new Set();
    for (const tag of en.tags) {
      assert.ok(typeof tag['x-slug'] === 'string' && /^[a-z0-9-]+$/.test(tag['x-slug']), `tag ${tag.name} missing slug`);
      assert.ok(!slugs.has(tag['x-slug']), `duplicate slug ${tag['x-slug']}`);
      slugs.add(tag['x-slug']);
      assert.ok(typeof tag['x-displayName'] === 'string' && tag['x-displayName'].length > 0, `tag ${tag.name} missing x-displayName`);
    }
    for (const tag of es.tags) {
      assert.ok(typeof tag['x-displayName'] === 'string', `es tag ${tag.name} missing x-displayName`);
    }
    assert.ok(Array.isArray(en['x-error-codes']) && en['x-error-codes'].length > 0);
    const e = en['x-error-codes'][0];
    assert.ok(typeof e.code === 'number' && typeof e.status === 'number' && typeof e.message === 'string');
  });

  it('has unique operationIds and non-empty summaries in both languages', () => {
    const ids = new Set();
    for (const [p, item] of Object.entries(en.paths)) {
      for (const [m, op] of Object.entries(item)) {
        assert.ok(!ids.has(op.operationId), `duplicate operationId ${op.operationId}`);
        ids.add(op.operationId);
        assert.ok(op.summary.length > 0, `empty summary ${p}`);
        assert.ok(op.description.length > 0, `empty description ${p}`);
        const esOp = es.paths[p][m];
        assert.ok(esOp.summary.length > 0 && esOp.description.length > 0, `empty es text ${p}`);
        assert.notEqual(esOp.summary, op.summary, `es summary identical to en for ${op.operationId}`);
      }
    }
  });

  it('every {param} in a path is declared as a path parameter', () => {
    for (const [p, item] of Object.entries(en.paths)) {
      const params = [...p.matchAll(/\{([^}]+)\}/g)].map((m) => m[1]);
      for (const op of Object.values(item)) {
        const declared = (op.parameters || []).filter((x) => x.in === 'path').map((x) => x.name);
        for (const name of params) {
          assert.ok(declared.includes(name), `${p} missing path param ${name} (op ${op.operationId})`);
        }
      }
    }
  });

  it('every $ref resolves inside the document', () => {
    const refs = [];
    const walk = (v) => {
      if (Array.isArray(v)) return v.forEach(walk);
      if (v && typeof v === 'object') {
        if (typeof v.$ref === 'string') refs.push(v.$ref);
        Object.values(v).forEach(walk);
      }
    };
    walk(en);
    for (const ref of refs) {
      assert.ok(ref.startsWith('#/'), `external ref ${ref}`);
      const target = ref.slice(2).split('/').reduce((o, k) => o?.[k], en);
      assert.ok(target !== undefined, `unresolved $ref ${ref}`);
    }
    assert.ok(refs.length > 0);
  });

  it('no leftover bilingual {en, es} objects in resolved specs', () => {
    const findBilingual = (v) => {
      if (Array.isArray(v)) return v.some(findBilingual);
      if (v && typeof v === 'object') {
        if (typeof v.en === 'string' && typeof v.es === 'string') return true;
        return Object.values(v).some(findBilingual);
      }
      return false;
    };
    assert.equal(findBilingual(en.paths), false);
    assert.equal(findBilingual(es.paths), false);
  });

  it('contains no internal/operational terms', () => {
    // `admin` is word-boundary-matched: real upstream data legitimately
    // contains siteAdmin / GUILD_ONBOARDING_ADMIN_ONLY / ADMINISTRACION.
    const forbidden = [
      /x-api-key/i, /api key/i, /clave de api/i, /INTERNAL_API_KEY/i,
      /TOYHOUSE_COOKIES/i, /GITHUB_TOKEN/i, /cookie/i, /redis/i,
      /supabase/i, /mysql/i, /betterGithub/i, /cloudflare/i,
      /\badmin\b/i, /x-internal/i, /securitySchemes/i,
    ];
    for (const spec of [en, es]) {
      const json = JSON.stringify(spec);
      for (const term of forbidden) {
        assert.ok(!term.test(json), `forbidden term ${term} found in spec`);
      }
    }
  });
});

describe('GET /openapi.json', () => {
  const app = createApp();
  it('serves the English spec with cache headers', async () => {
    const res = await request(app).get('/openapi.json');
    assert.equal(res.status, 200);
    assert.equal(res.body.openapi, '3.1.0');
    assert.equal(res.body['x-lang'], 'en');
    assert.match(res.headers['cache-control'], /max-age=300/);
  });
  it('serves the Spanish spec via ?lang=es', async () => {
    const res = await request(app).get('/openapi.json?lang=es');
    assert.equal(res.status, 200);
    assert.equal(res.body['x-lang'], 'es');
    const en = await request(app).get('/openapi.json');
    assert.notEqual(res.body.info.description, en.body.info.description);
  });
  it('rejects unsupported languages', async () => {
    const res = await request(app).get('/openapi.json?lang=fr');
    assert.equal(res.status, 400);
  });
});
