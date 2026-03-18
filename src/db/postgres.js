/**
 * PostgreSQL / Supabase Database Adapter
 * 
 * Drop-in replacement for sqlite.js — provides the same interface
 * but connects to a PostgreSQL database (compatible with Supabase).
 * 
 * Activated when one of these env vars is set:
 *   DATABASE_URL, POSTGRES_URL, or SUPABASE_URL
 * 
 * To migrate from SQLite to Supabase:
 *   1. Run migrations/001_init.sql in your Supabase SQL editor
 *   2. Set DATABASE_URL or SUPABASE_URL in your .env
 *   3. Restart the backend — no code changes needed
 */

import pg from 'pg';
const { Pool } = pg;

let pool;

/**
 * Returns the singleton pg connection pool.
 */
export function getPool() {
    if (!pool) {
        const connectionString =
            process.env.DATABASE_URL ||
            process.env.POSTGRES_URL ||
            process.env.SUPABASE_URL;

        pool = new Pool({
            connectionString,
            ssl: process.env.NODE_ENV === 'production'
                ? { rejectUnauthorized: false }
                : false,
            max: 10,
            idleTimeoutMillis: 30000,
            connectionTimeoutMillis: 2000,
        });

        pool.on('error', (err) => {
            console.error('PostgreSQL pool error:', err.message);
        });
    }
    return pool;
}

/**
 * Execute a query with automatic connection management.
 * @param {string} text - SQL query string with $1, $2, ... placeholders
 * @param {Array} params - Query parameters
 */
export async function query(text, params = []) {
    const client = await getPool().connect();
    try {
        const result = await client.query(text, params);
        return result;
    } finally {
        client.release();
    }
}

/**
 * Initialize the database.
 * For Supabase: tables should already exist from the SQL migration.
 * For bare Postgres: this will create tables if they don't exist.
 */
export async function initDatabase() {
    try {
        // Test the connection
        await query('SELECT 1');
        console.log('✅ PostgreSQL/Supabase connected successfully');

        // If using bare Postgres (not Supabase managed), create tables
        if (!process.env.SUPABASE_URL) {
            console.log('ℹ️  Non-Supabase Postgres detected — running schema creation...');
            // Import and run the migration inline
            const { createTables } = await import('./migrations/createTables.js');
            await createTables(query);

            // Add messages table if missing (idempotent-ish)
            await query(`CREATE TABLE IF NOT EXISTS messages (
        id SERIAL PRIMARY KEY,
        "fullName" TEXT NOT NULL,
        email TEXT NOT NULL,
        "companyName" TEXT,
        service TEXT,
        message TEXT NOT NULL,
        status TEXT DEFAULT 'new',
        "createdAt" TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )`);
            console.log('Messages table ready (Postgres)');
        } else {
            console.log('ℹ️  Supabase detected — assuming schema is managed via migrations');
        }

        // Discounts and coupons tables (idempotent for both Supabase and bare Postgres)
        await query(`
            CREATE TABLE IF NOT EXISTS service_discounts (
                id SERIAL PRIMARY KEY,
                service_key TEXT NOT NULL UNIQUE,
                discount_type TEXT NOT NULL CHECK (discount_type IN ('percentage', 'fixed')),
                discount_value NUMERIC(12,2) NOT NULL,
                enabled BOOLEAN DEFAULT TRUE,
                created_at TIMESTAMPTZ DEFAULT NOW(),
                updated_at TIMESTAMPTZ DEFAULT NOW()
            )
        `);
        await query(`
            CREATE TABLE IF NOT EXISTS coupons (
                id SERIAL PRIMARY KEY,
                code TEXT UNIQUE NOT NULL,
                discount_type TEXT NOT NULL CHECK (discount_type IN ('percentage', 'fixed')),
                discount_value NUMERIC(12,2) NOT NULL,
                max_uses INTEGER NOT NULL,
                used_count INTEGER DEFAULT 0,
                status TEXT DEFAULT 'active' CHECK (status IN ('active', 'expired', 'fully_used')),
                created_at TIMESTAMPTZ DEFAULT NOW(),
                updated_at TIMESTAMPTZ DEFAULT NOW()
            )
        `);
        console.log('Service discounts & coupons tables ready');
    } catch (err) {
        console.error('❌ PostgreSQL initialization failed:', err.message);
        throw err;
    }
}

// ─── Higher-level abstraction wrappers ───────────────────────────────────────

export const orders = {
    findAll: async (filters = {}) => {
        const conditions = ['1=1'];
        const params = [];
        let i = 1;

        if (filters.status) { conditions.push(`status = $${i++}`); params.push(filters.status); }
        if (filters.service_type) { conditions.push(`service_type = $${i++}`); params.push(filters.service_type); }

        const limit = parseInt(filters.limit) || 100;
        const offset = parseInt(filters.offset) || 0;
        params.push(limit, offset);

        const { rows } = await query(
            `SELECT * FROM orders WHERE ${conditions.join(' AND ')} ORDER BY date_created DESC LIMIT $${i - 2} OFFSET $${i - 1}`,
            params
        );
        return rows;
    },

    findById: async (orderId) => {
        const { rows } = await query('SELECT * FROM orders WHERE order_id = $1', [orderId]);
        return rows[0] || null;
    },

    create: async (data) => {
        const {
            order_id, customer_name, customer_email, customer_phone,
            service_type, status = 'pending', details, service_fields,
            file_paths = '[]', notes, admin_notes,
        } = data;
        const { rows } = await query(
            `INSERT INTO orders (order_id, customer_name, customer_email, customer_phone, service_type, status, details, service_fields, file_paths, notes, admin_notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
            [order_id, customer_name, customer_email, customer_phone, service_type, status, details, service_fields, file_paths, notes, admin_notes]
        );
        return rows[0];
    },

    updateStatus: async (orderId, status) => {
        const { rows } = await query(
            `UPDATE orders SET status = $1, date_updated = NOW() WHERE order_id = $2 RETURNING *`,
            [status, orderId]
        );
        return rows[0] || null;
    },

    updatePrice: async (orderId, finalPrice) => {
        const { rows } = await query(
            `UPDATE orders SET "finalPrice" = $1, price = $1, date_updated = NOW() WHERE order_id = $2 RETURNING *`,
            [finalPrice, orderId]
        );
        return rows[0] || null;
    },
};

export const admin = {
    findByUsername: async (username) => {
        const { rows } = await query('SELECT * FROM admin_users WHERE username = $1', [username]);
        return rows[0] || null;
    },

    findById: async (id) => {
        const { rows } = await query('SELECT * FROM admin_users WHERE id = $1', [id]);
        return rows[0] || null;
    },

    create: async (username, passwordHash) => {
        const { rows } = await query(
            `INSERT INTO admin_users (username, password_hash) VALUES ($1, $2) RETURNING id, username`,
            [username, passwordHash]
        );
        return rows[0];
    },

    updatePassword: async (id, newHash) => {
        await query('UPDATE admin_users SET password_hash = $1 WHERE id = $2', [newHash, id]);
    },
};

export const settings = {
    get: async (key) => {
        const { rows } = await query('SELECT value FROM settings WHERE key = $1', [key]);
        return rows[0] ? rows[0].value : null;
    },

    getAll: async () => {
        const { rows } = await query('SELECT key, value FROM settings ORDER BY key');
        return rows;
    },

    set: async (key, value) => {
        await query(
            `INSERT INTO settings (key, value, updated_at) VALUES ($1, $2, NOW())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
            [key, value]
        );
    },
};

export const services = {
    findAll: async () => {
        const { rows } = await query('SELECT * FROM services ORDER BY sort_order ASC');
        return rows;
    },
};

export const serviceDiscounts = {
    findAll: async () => {
        const { rows } = await query('SELECT * FROM service_discounts ORDER BY service_key');
        return rows;
    },
    findByServiceKey: async (serviceKey) => {
        const { rows } = await query(
            'SELECT * FROM service_discounts WHERE service_key = $1 AND enabled = TRUE',
            [serviceKey]
        );
        return rows[0] || null;
    },
    upsert: async (data) => {
        const { service_key, discount_type, discount_value, enabled } = data;
        const { rows } = await query(
            `INSERT INTO service_discounts (service_key, discount_type, discount_value, enabled)
             VALUES ($1, $2, $3, $4)
             ON CONFLICT (service_key) DO UPDATE SET
             discount_type = EXCLUDED.discount_type,
             discount_value = EXCLUDED.discount_value,
             enabled = EXCLUDED.enabled,
             updated_at = NOW()
             RETURNING id`,
            [service_key, discount_type, discount_value, !!enabled]
        );
        return rows[0].id;
    },
    deleteByServiceKey: async (serviceKey) => {
        const { rowCount } = await query('DELETE FROM service_discounts WHERE service_key = $1', [serviceKey]);
        return rowCount;
    },
};

export const coupons = {
    findAll: async () => {
        const { rows } = await query('SELECT * FROM coupons ORDER BY created_at DESC');
        return rows;
    },
    findByCode: async (code) => {
        const normalized = (code || '').trim().toUpperCase();
        const { rows } = await query('SELECT * FROM coupons WHERE code = $1', [normalized]);
        return rows[0] || null;
    },
    findById: async (id) => {
        const { rows } = await query('SELECT * FROM coupons WHERE id = $1', [id]);
        return rows[0] || null;
    },
    create: async (data) => {
        const { code, discount_type, discount_value, max_uses } = data;
        const normalized = (code || '').trim().toUpperCase();
        const { rows } = await query(
            `INSERT INTO coupons (code, discount_type, discount_value, max_uses, used_count, status)
             VALUES ($1, $2, $3, $4, 0, 'active') RETURNING id`,
            [normalized, discount_type, discount_value, max_uses]
        );
        return rows[0].id;
    },
    delete: async (id) => {
        const { rowCount } = await query('DELETE FROM coupons WHERE id = $1', [id]);
        return rowCount;
    },
    incrementUsed: async (id) => {
        const { rowCount } = await query(
            'UPDATE coupons SET used_count = used_count + 1, updated_at = NOW() WHERE id = $1',
            [id]
        );
        return rowCount;
    },
    setStatus: async (id, status) => {
        const { rowCount } = await query(
            'UPDATE coupons SET status = $1, updated_at = NOW() WHERE id = $2',
            [status, id]
        );
        return rowCount;
    },
};

export const messages = {
    findAll: async () => {
        const { rows } = await query('SELECT * FROM messages ORDER BY "createdAt" DESC');
        return rows;
    },
    findById: async (id) => {
        const { rows } = await query('SELECT * FROM messages WHERE id = $1', [id]);
        return rows[0] || null;
    },
    create: async (data) => {
        const { fullName, email, companyName, service, message } = data;
        const { rows } = await query(
            'INSERT INTO messages ("fullName", email, "companyName", service, message) VALUES ($1, $2, $3, $4, $5) RETURNING id',
            [fullName, email, companyName, service, message]
        );
        return rows[0].id;
    },
    updateStatus: async (id, status) => {
        const { rowCount } = await query(
            'UPDATE messages SET status = $1 WHERE id = $2',
            [status, id]
        );
        return rowCount;
    },
    delete: async (id) => {
        const { rowCount } = await query('DELETE FROM messages WHERE id = $1', [id]);
        return rowCount;
    },
};

export const notifications = {
    create: async (data) => {
        const { type, order_id, message, description, reference_id } = data;
        const { rows } = await query(
            'INSERT INTO notifications (type, order_id, message, description, reference_id) VALUES ($1, $2, $3, $4, $5) RETURNING id',
            [type, order_id, message, description, reference_id]
        );
        return rows[0].id;
    },
    findAll: async (filters = {}) => {
        const { limit = 20, unread_only = true } = filters;
        let sql = 'SELECT * FROM notifications WHERE 1=1';
        const params = [];
        let i = 1;

        if (unread_only) {
            sql += ` AND is_read = $${i++}`;
            params.push(false);
        }

        sql += ` ORDER BY created_at DESC LIMIT $${i++}`;
        params.push(parseInt(limit));

        const { rows } = await query(sql, params);
        return rows;
    },
    getUnreadCount: async () => {
        const { rows } = await query('SELECT COUNT(*) as count FROM notifications WHERE is_read = $1', [false]);
        return parseInt(rows[0].count);
    },
    markAsRead: async (id) => {
        const { rowCount } = await query(
            'UPDATE notifications SET is_read = $1 WHERE id = $2 AND is_read = $3',
            [true, id, false]
        );
        return rowCount;
    },
    markAllAsRead: async () => {
        const { rowCount } = await query('UPDATE notifications SET is_read = $1 WHERE is_read = $2', [true, false]);
        return rowCount;
    },
};

export default {
    getPool,
    query,
    initDatabase,
    orders,
    admin,
    settings,
    services,
    serviceDiscounts,
    coupons,
    messages,
    notifications,
};
