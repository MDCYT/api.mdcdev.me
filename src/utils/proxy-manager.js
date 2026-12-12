const axios = require('axios');

let cachedProxies = [];
let lastProxyUpdate = null;
let isUpdatingProxies = false;
let proxyUpdateIntervalId = null;

async function requestJsonWithRetry(url, headers = {}, timeout = 30000, maxAttempts = 3) {
  let lastError;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const response = await axios.get(url, {
        timeout,
        headers: {
          ...headers,
          // En reintentos desactivar compresion y keep-alive para evitar "Premature close"
          ...(attempt > 1 ? { 'Accept-Encoding': 'identity', Connection: 'close' } : {}),
        },
        responseType: 'json',
        validateStatus: () => true,
      });

      if (response.status < 200 || response.status >= 300) {
        throw new Error(`Error en API de proxies: ${response.status}`);
      }

      if (typeof response.data === 'string') {
        return JSON.parse(response.data);
      }

      return response.data;
    } catch (error) {
      lastError = error;
      if (attempt < maxAttempts) {
        await new Promise((resolve) => setTimeout(resolve, 1000 * attempt));
      }
    }
  }

  throw lastError;
}

/**
 * Obtiene proxies desde la API de ProxyScrape
 */
async function fetchProxiesFromAPI() {
  if (isUpdatingProxies) {
    console.log('Proxies: actualizacion ya en progreso...');
    return cachedProxies;
  }

  isUpdatingProxies = true;

  try {
    const proxyApiUrl = process.env.PROXY_API_URL ||
      'https://api.proxyscrape.com/v4/free-proxy-list/get?request=display_proxies&proxy_format=protocolipport&format=json';

    console.log('Proxies: obteniendo lista desde ProxyScrape...');

    const data = await requestJsonWithRetry(
      proxyApiUrl,
      {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        Accept: 'application/json',
      },
      30000,
      3
    );

    if (!data?.proxies || data.proxies.length === 0) {
      throw new Error('No proxies disponibles en la API');
    }

    // Filtrar proxies HTTP/HTTPS vivos (compatibles con HttpsProxyAgent) y con buen tiempo de respuesta
    const validProxies = data.proxies
      .filter(p => p.alive && p.timeout < 5000 && (!p.protocol || p.protocol === 'http' || p.protocol === 'https'))
      .map(p => p.proxy)
      .slice(0, 100); // Limitar a 100 proxies

    cachedProxies = validProxies;
    lastProxyUpdate = new Date();

    console.log(`Proxies: ${validProxies.length} cargados en RAM (${data.shown_records}/${data.total_records} disponibles)`);

    return validProxies;
  } catch (error) {
    console.error('Proxies: error al obtener proxies:', error.message);

    // Si falló y tenemos proxies en caché, mantener los viejos
    if (cachedProxies.length > 0) {
      console.log(`Proxies: usando ${cachedProxies.length} proxies en cache`);
      return cachedProxies;
    }

    return [];
  } finally {
    isUpdatingProxies = false;
  }
}

/**
 * Selecciona un proxy aleatorio de los cacheados
 */
function getRandomProxy() {
  if (cachedProxies.length === 0) {
    return null;
  }
  const randomIndex = Math.floor(Math.random() * cachedProxies.length);
  return cachedProxies[randomIndex];
}

/**
 * Obtiene información del estado de los proxies
 */
function getProxyStatus() {
  return {
    totalProxies: cachedProxies.length,
    lastUpdate: lastProxyUpdate,
    isUpdating: isUpdatingProxies,
    proxies: cachedProxies.slice(0, 10), // Mostrar los primeros 10 como ejemplo
  };
}

/**
 * Inicia la actualización periódica de proxies
 */
function startPeriodicProxyUpdate() {
  if (proxyUpdateIntervalId) {
    return;
  }

  const intervalMs = parseInt(process.env.PROXY_UPDATE_INTERVAL) || 3600000; // 1 hora por defecto

  console.log(`Proxies: actualizaciones cada ${intervalMs / 60000} minutos`);

  // Actualizar inmediatamente
  fetchProxiesFromAPI();

  // Luego periódicamente
  proxyUpdateIntervalId = setInterval(() => {
    fetchProxiesFromAPI();
  }, intervalMs);

  if (typeof proxyUpdateIntervalId.unref === 'function') {
    proxyUpdateIntervalId.unref();
  }
}

module.exports = {
  fetchProxiesFromAPI,
  getRandomProxy,
  getProxyStatus,
  startPeriodicProxyUpdate,
  getCachedProxies: () => cachedProxies,
};
