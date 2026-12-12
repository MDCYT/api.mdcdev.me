const { L, ok } = require('../helpers');

module.exports = {
  '/v2/peru/igp': {
    get: {
      operationId: 'getPeruIgpIndex', tags: ['Meta'],
      summary: L('IGP module index', 'Índice del módulo IGP'),
      description: L('Lists the IGP earthquakes endpoints with examples.', 'Lista los endpoints de sismos del IGP con ejemplos.'),
      responses: { 200: ok('Module listing.', 'Listado del módulo.') },
      'x-sample': { path: '/v2/peru/igp' },
    },
  },
  '/v2/peru/bomberos': {
    get: {
      operationId: 'getPeruBomberosIndex', tags: ['Meta'],
      summary: L('Bomberos module index', 'Índice del módulo Bomberos'),
      description: L('Lists the Bomberos endpoints with examples.', 'Lista los endpoints de Bomberos con ejemplos.'),
      responses: { 200: ok('Module listing.', 'Listado del módulo.') },
      'x-sample': { path: '/v2/peru/bomberos' },
    },
  },
  '/v2/peru/indeci': {
    get: {
      operationId: 'getPeruIndeciIndex', tags: ['Meta'],
      summary: L('INDECI module index', 'Índice del módulo INDECI'),
      description: L('Lists the INDECI endpoints with examples.', 'Lista los endpoints de INDECI con ejemplos.'),
      responses: { 200: ok('Module listing.', 'Listado del módulo.') },
      'x-sample': { path: '/v2/peru/indeci' },
    },
  },
  '/v2/peru/inei': {
    get: {
      operationId: 'getPeruIneiIndex', tags: ['Meta'],
      summary: L('INEI module index', 'Índice del módulo INEI'),
      description: L('Lists the INEI endpoints with examples.', 'Lista los endpoints de INEI con ejemplos.'),
      responses: { 200: ok('Module listing.', 'Listado del módulo.') },
      'x-sample': { path: '/v2/peru/inei' },
    },
  },
};
