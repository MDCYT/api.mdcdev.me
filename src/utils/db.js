const { createClient } = require('redis');
const config = require('../config');
const { onShutdown } = require('./lifecycle');

// Almacenar clientes por número de base de datos
const clientCache = new Map();
let memoryFallbackLogged = false;
const warnTimestamps = new Map();

function logMemoryFallbackOnce() {
    if (!memoryFallbackLogged) {
        memoryFallbackLogged = true;
        console.info('Redis: REDIS_URL no configurada, usando almacenamiento en memoria');
    }
}

function throttledWarn(key, message, ...args) {
    const now = Date.now();
    const last = warnTimestamps.get(key) || 0;
    if (now - last > 60000) {
        warnTimestamps.set(key, now);
        console.warn(message, ...args);
    }
}

function withTimeout(promise, ms) {
    let timeoutId;
    const timeout = new Promise((resolve, reject) => {
        timeoutId = setTimeout(() => reject(new Error(`Redis: comando agotó el tiempo de espera (${ms}ms)`)), ms);
        if (typeof timeoutId.unref === 'function') timeoutId.unref();
    });
    return Promise.race([promise, timeout]).finally(() => clearTimeout(timeoutId));
}

// Almacén en RAM con expiración real de TTL
class MemoryStore {
    constructor() {
        this.data = new Map();
    }

    _fullKey(prefix, key) {
        return `${prefix}-${key}`;
    }

    _isExpired(entry) {
        return entry.expiresAt !== null && entry.expiresAt <= Date.now();
    }

    _getEntry(fullKey) {
        const entry = this.data.get(fullKey);
        if (!entry) return null;
        if (this._isExpired(entry)) {
            this.data.delete(fullKey);
            return null;
        }
        return entry;
    }

    async set(fullKey, value, ttlSeconds = null) {
        const expiresAt = Number.isFinite(ttlSeconds) && ttlSeconds > 0
            ? Date.now() + ttlSeconds * 1000
            : null;
        this.data.set(fullKey, { value, expiresAt });
    }

    async get(fullKey) {
        const entry = this._getEntry(fullKey);
        return entry ? entry.value : null;
    }

    async del(fullKey) {
        this.data.delete(fullKey);
    }

    async exists(fullKey) {
        return this._getEntry(fullKey) ? 1 : 0;
    }

    async keys() {
        const result = [];
        for (const key of this.data.keys()) {
            if (this._getEntry(key)) result.push(key);
        }
        return result;
    }

    async flushDb() {
        this.data.clear();
    }

    async expire(fullKey, seconds) {
        const entry = this._getEntry(fullKey);
        if (entry && Number.isFinite(seconds) && seconds > 0) {
            entry.expiresAt = Date.now() + seconds * 1000;
        }
    }
}

const memoryStore = new MemoryStore();

function buildRedisUrl(database) {
    const url = new URL(config.redisUrl);
    url.pathname = `/${database}`;
    return url.toString();
}

function getOrCreateClient(database) {
    let client = clientCache.get(database);
    if (client) return client;

    let errorLogged = false;
    client = createClient({
        url: buildRedisUrl(database),
        disableOfflineQueue: true,
        pingInterval: 30000,
        socket: {
            connectTimeout: 5000,
            reconnectStrategy: (retries) => {
                errorLogged = false;
                return Math.min(retries * 500, 30000);
            },
        },
    });

    client.on('error', (error) => {
        if (!errorLogged) {
            errorLogged = true;
            throttledWarn(`redis-conn-${database}`, `Redis (DB ${database}): error de conexión:`, error.message);
        }
    });

    client.on('ready', () => {
        errorLogged = false;
    });

    client.connect().catch(() => {
        // El cliente sigue reintentando en segundo plano
    });

    clientCache.set(database, client);
    return client;
}

const readyWaits = new Map();

function waitForReady(client, database, waitForReadyMs) {
    let pending = readyWaits.get(client);
    if (!pending) {
        pending = new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                cleanup();
                reject(new Error(`Redis (DB ${database}): cliente no conectado`));
            }, waitForReadyMs);
            if (typeof timer.unref === 'function') timer.unref();
            const onReady = () => {
                cleanup();
                resolve();
            };
            const cleanup = () => {
                clearTimeout(timer);
                client.off('ready', onReady);
                readyWaits.delete(client);
            };
            client.on('ready', onReady);
        });
        readyWaits.set(client, pending);
    }
    return pending;
}

async function getRedisClient(database, { waitForReadyMs = config.redisCommandTimeoutMs } = {}) {
    if (!config.redisUrl) {
        throw new Error('Redis: REDIS_URL no configurada');
    }
    const client = getOrCreateClient(database);
    if (!client.isReady) {
        await waitForReady(client, database, waitForReadyMs);
    }
    return client;
}

async function quitAllClients() {
    for (const client of clientCache.values()) {
        try {
            if (client.isOpen) {
                const quitting = client.quit();
                quitting.catch(() => {});
                await Promise.race([
                    quitting,
                    new Promise((resolve) => setTimeout(resolve, 1000)),
                ]);
            }
        } catch {
            // ignorado
        }
        try {
            await Promise.resolve(client.disconnect()).catch(() => {});
        } catch {
            // ignorado
        }
    }
    clientCache.clear();
}

onShutdown('redis-clients', quitAllClients);

class DB {
    constructor(database, prefix = "") {
        this.database = database;
        this.prefix = prefix;
    }

    _key(key) {
        return `${this.prefix}-${key}`;
    }

    async _execute(operation, memoryFallback) {
        if (!config.redisUrl) {
            logMemoryFallbackOnce();
            return memoryFallback();
        }
        try {
            const client = getOrCreateClient(this.database);
            return await withTimeout(operation(client), config.redisCommandTimeoutMs);
        } catch (error) {
            throttledWarn(`redis-op-${this.database}`, `Redis (DB ${this.database}): error en operación, usando memoria:`, error.message);
            return memoryFallback();
        }
    }

    async set(key, value) {
        const fullKey = this._key(key);
        const serialized = JSON.stringify(value);
        return this._execute(
            (client) => client.set(fullKey, serialized),
            () => memoryStore.set(fullKey, serialized)
        );
    }

    async setEx(key, seconds, value) {
        const fullKey = this._key(key);
        const serialized = JSON.stringify(value);
        return this._execute(
            (client) => client.set(fullKey, serialized, { EX: seconds }),
            () => memoryStore.set(fullKey, serialized, seconds)
        );
    }

    async get(key) {
        const fullKey = this._key(key);
        const raw = await this._execute(
            (client) => client.get(fullKey),
            () => memoryStore.get(fullKey)
        );
        if (raw === null || raw === undefined) return null;
        try {
            return JSON.parse(raw);
        } catch {
            return null;
        }
    }

    async delete(key) {
        const fullKey = this._key(key);
        return this._execute(
            (client) => client.del(fullKey),
            () => memoryStore.del(fullKey)
        );
    }

    async exists(key) {
        const fullKey = this._key(key);
        return this._execute(
            (client) => client.exists(fullKey),
            () => memoryStore.exists(fullKey)
        );
    }

    async keys() {
        return this._execute(
            (client) => client.keys('*'),
            () => memoryStore.keys()
        );
    }

    async flush() {
        return this._execute(
            (client) => client.flushDb(),
            () => memoryStore.flushDb()
        );
    }

    async close() {
        // Los clientes compartidos se cierran mediante los hooks de apagado
    }

    async expire(key, seconds) {
        const fullKey = this._key(key);
        return this._execute(
            (client) => client.expire(fullKey, seconds),
            () => memoryStore.expire(fullKey, seconds)
        );
    }

    async sendCommand(args) {
        if (!config.redisUrl) {
            throw new Error('sendCommand no está disponible sin Redis');
        }
        const client = await getRedisClient(this.database);
        return withTimeout(client.sendCommand(args), config.redisCommandTimeoutMs);
    }
}

module.exports = {
    DB,
    getRedisClient,
    quitAllClients,
};
