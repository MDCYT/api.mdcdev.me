if (process.env.NODE_ENV !== 'production' && process.env.NODE_ENV !== 'test') {
    try {
        require('dotenv').config({ quiet: true });
    } catch {
        // .env is optional; ignore failures
    }
}
