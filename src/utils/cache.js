const { DB } = require('./db');

//Make a cache class using the redis module, when you create a new cache, you can set the time to live for the cache in seconds
class Cache {
    constructor(prefix, database, ttl) {
        const client = new DB(database, prefix);
        this.client = client;
        this.ttl = ttl;
    }

    async has(key) {
        try {
            return await this.client.exists(key);
        } catch {
            return 0;
        }
    }

    //Set a value in the cache
    async set(key, value, ttl = this.ttl) {
        const seconds = Math.floor(ttl);
        if (!Number.isFinite(seconds) || seconds <= 0) return;
        try {
            await this.client.setEx(key, seconds, JSON.stringify(value));
        } catch {
            // El cache nunca debe rechazar hacia el caller
        }
    }

    //Get a value from the cache
    async get(key) {
        try {
            const raw = await this.client.get(key);
            if (raw === null || raw === undefined) return null;
            return typeof raw === 'string' ? JSON.parse(raw) : raw;
        } catch {
            return null;
        }
    }

    //Delete a value from the cache
    async delete(key) {
        try {
            await this.client.delete(key);
        } catch {
            // ignorado
        }
    }
}

module.exports = {
    Cache
};
