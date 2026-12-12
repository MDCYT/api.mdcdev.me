const L = (en, es) => {
  if (en && typeof en === 'object' && 'en' in en) return en;
  return { en, es };
};

const errorResponse = (en, es) => ({
  description: L(en, es),
  content: {
    'application/json': {
      schema: { $ref: '#/components/schemas/Error' },
    },
  },
});

const errors = (list) => Object.fromEntries(
  list.map(([status, en, es]) => [status, errorResponse(en, es)]),
);

const pathParam = (name, en, es, schema = {}) => ({
  name,
  in: 'path',
  required: true,
  schema: { type: 'string', ...schema },
  description: L(en, es),
});

const queryParam = (name, en, es, schema = {}) => ({
  name,
  in: 'query',
  required: false,
  schema: { type: 'string', ...schema },
  description: L(en, es),
});

const ok = (en, es, content = { 'application/json': { schema: { type: 'object' } } }) => ({
  description: L(en, es),
  content,
});

const operation = (op) => op;

module.exports = { L, errorResponse, errors, pathParam, queryParam, ok, operation };
