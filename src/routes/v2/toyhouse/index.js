const { Router } = require('express');
const router = Router();

router.get('/', (req, res) => {
  res.json({
    message: 'API de Toyhouse',
    description: 'Obtén información pública de usuarios de Toyhouse.',
    endpoints: {
      'GET /users/:username': 'Obtiene información de un usuario',
      'GET /users/:username/characters': 'Personajes del usuario (paginado, ?folder= ?page=)',
      'GET /users/:username/favorites': 'Favoritos del usuario (paginado)',
      'GET /users/:username/stats': 'Estadísticas del usuario',
      'GET /users/:username/art': 'Galería de arte del usuario (paginado)',
      'GET /users/:username/worlds': 'Mundos del usuario',
      'GET /users/:username/comments': 'Comentarios del usuario (paginado)',
      'GET /users/:username/bulletins': 'Boletines del usuario (paginado)',
      'GET /characters/:id': 'Información de un personaje',
      'GET /characters/:id/gallery': 'Galería del personaje (paginado)',
      'GET /characters/:id/comments': 'Comentarios del personaje (paginado)',
    },
    examples: {
      'Usuario': '/users/mdcyt',
    },
  });
});

module.exports = router;
