const { Router } = require('express');
const router = Router();

router.get('/', (req, res) => {
  res.json({
    message: 'API de GitHub',
    description: 'Obtén información pública de GitHub (usuarios y repositorios).',
    endpoints: {
      'GET /users/:username': 'Obtiene información de un usuario',
      'GET /users/:username/repos': 'Repositorios del usuario (paginado: ?type&sort&direction&page&per_page)',
      'GET /users/:username/contributions': 'Calendario de contribuciones (requiere GITHUB_TOKEN, ?year=YYYY)',
      'GET /repositories/:username/:repository': 'Obtiene información de un repositorio',
      'GET /repositories/:username/:repository/releases': 'Releases (paginado); /releases/latest para la última',
      'GET /repositories/:username/:repository/commits': 'Commits (paginado, ?sha=rama)',
      'GET /repositories/:username/:repository/issues': 'Issues (paginado, ?state=open|closed|all)',
      'GET /repositories/:username/:repository/pulls': 'Pull requests (paginado, ?state=open|closed|all)',
      'GET /repositories/:username/:repository/readme': 'README del repositorio (contenido decodificado)',
    },
    examples: {
      'Usuario': '/users/mdcyt',
      'Repositorio': '/repositories/mdcyt/api.mdcdev.me',
    },
  });
});

module.exports = router;
