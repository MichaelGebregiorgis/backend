/**
 * SQLite Database Adapter
 * 
 * This module initializes SQLite and provides an abstraction layer
 * that matches the same interface as postgres.js — allowing the
 * DB backend to be swapped via environment variables.
 * 
 * Switch to Postgres/Supabase: set DATABASE_URL, POSTGRES_URL, or SUPABASE_URL in .env
 */

import sqlite3 from 'sqlite3';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// In production serverless (e.g., /tmp), use /tmp. Otherwise, use the db_legacy folder to preserve existing data.
const isServerless = !!process.env.VERCEL;
const DB_PATH = isServerless
    ? '/data/orders.db'
    : join(__dirname, '..', 'db_legacy', 'orders.db');

let db;

/**
 * Returns the singleton SQLite database connection.
 * Creates it if it doesn't exist yet.
 */
export function getDatabase() {
    if (!db) {
        db = new sqlite3.Database(DB_PATH, (err) => {
            if (err) {
                console.error('❌ SQLite connection error:', err.message);
            } else {
                console.log('Connected to SQLite database');
                // Enable WAL mode for better concurrent read performance
                db.run('PRAGMA journal_mode=WAL;');
                db.run('PRAGMA foreign_keys=ON;');
            }
        });
    }
    return db;
}

/**
 * Initialize the database — creates all tables if they don't exist.
 * Safe to call multiple times (idempotent).
 */
export function initDatabase() {
    return new Promise((resolve, reject) => {
        const db = getDatabase();

        db.serialize(() => {
            // Orders table
            db.run(`CREATE TABLE IF NOT EXISTS orders (
        order_id TEXT PRIMARY KEY,
        customer_name TEXT,
        customer_email TEXT,
        customer_phone TEXT,
        service_type TEXT,
        status TEXT DEFAULT 'pending',
        details TEXT,
        service_fields TEXT,
        file_paths TEXT DEFAULT '[]',
        notes TEXT,
        admin_notes TEXT,
        price REAL DEFAULT NULL,
        finalPrice REAL DEFAULT NULL,
        date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
        date_updated DATETIME DEFAULT CURRENT_TIMESTAMP
      )`, (err) => { if (err) console.error('orders table error:', err); else console.log('Orders table ready'); });

            // Order updates / history
            db.run(`CREATE TABLE IF NOT EXISTS order_updates (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id TEXT NOT NULL,
        status TEXT,
        message TEXT,
        timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY(order_id) REFERENCES orders(order_id)
      )`, (err) => { if (err) console.error('order_updates table error:', err); else console.log('Order_updates table ready'); });

            // Admin users
            db.run(`CREATE TABLE IF NOT EXISTS admin_users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT DEFAULT 'admin',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`, (err) => { if (err) console.error('admin_users table error:', err); else console.log('Admin_users table ready'); });

            // Token blacklist (for secure JWT logout)
            db.run(`CREATE TABLE IF NOT EXISTS token_blacklist (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        token_hash TEXT UNIQUE NOT NULL,
        expires_at DATETIME NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`, (err) => { if (err) console.error('token_blacklist table error:', err); else console.log('Token_blacklist table ready'); });

            // Service fields configuration
            db.run(`CREATE TABLE IF NOT EXISTS service_fields (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        service_type TEXT NOT NULL,
        field_name TEXT NOT NULL,
        field_label TEXT,
        field_type TEXT DEFAULT 'text',
        field_options TEXT,
        is_required INTEGER DEFAULT 0,
        sort_order INTEGER DEFAULT 0
      )`, (err) => { if (err) console.error('service_fields table error:', err); else console.log('Service_fields table ready'); });

            // Services catalog
            db.run(`CREATE TABLE IF NOT EXISTS services (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        description TEXT,
        is_active INTEGER DEFAULT 1,
        sort_order INTEGER DEFAULT 0
      )`, (err) => { if (err) console.error('services table error:', err); else console.log('Services table ready'); });

            // App settings (key/value pairs)
            db.run(`CREATE TABLE IF NOT EXISTS settings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        key TEXT UNIQUE NOT NULL,
        value TEXT,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`, (err) => { if (err) console.error('settings table error:', err); else console.log('Settings table ready'); });

            // Notifications
            db.run(`CREATE TABLE IF NOT EXISTS notifications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        message TEXT,
        description TEXT,
        type TEXT DEFAULT 'info',
        is_read INTEGER DEFAULT 0,
        reference_id TEXT,
        order_id TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`, (err) => { if (err) console.error('notifications table error:', err); else console.log('Notifications table ready'); });

            // Activity log
            db.run(`CREATE TABLE IF NOT EXISTS activity_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        admin_id INTEGER,
        action TEXT NOT NULL,
        order_id TEXT,
        details TEXT,
        timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
      )`, (err) => { if (err) console.error('activity_log table error:', err); else console.log('Activity_log table ready'); });

            // Order tags
            db.run(`CREATE TABLE IF NOT EXISTS order_tags (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id TEXT NOT NULL,
        tag TEXT NOT NULL,
        FOREIGN KEY(order_id) REFERENCES orders(order_id)
      )`, (err) => {
                if (err) console.error('order_tags table error:', err);
                else {
                    console.log('Order_tags table ready');
                }
            });

            // Contact Messages table (using requested schema)
            db.run(`CREATE TABLE IF NOT EXISTS messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        fullName TEXT NOT NULL,
        email TEXT NOT NULL,
        companyName TEXT,
        service TEXT,
        message TEXT NOT NULL,
        status TEXT DEFAULT 'new',
        createdAt DATETIME DEFAULT CURRENT_TIMESTAMP
      )`, (err) => {
                if (err) console.error('messages table error:', err);
                else {
                    console.log('Messages table ready');
                    // Run data migrations after tables are ready
                    runMigrations(db).then(resolve).catch(resolve); // non-fatal
                }
            });

            // Service discounts (per-service discount for quotes page)
            db.run(`CREATE TABLE IF NOT EXISTS service_discounts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        service_key TEXT NOT NULL,
        discount_type TEXT NOT NULL CHECK(discount_type IN ('percentage', 'fixed')),
        discount_value REAL NOT NULL,
        enabled INTEGER DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(service_key)
      )`, (err) => { if (err) console.error('service_discounts table error:', err); else console.log('Service_discounts table ready'); });

            // Coupons (code-based discounts)
            db.run(`CREATE TABLE IF NOT EXISTS coupons (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        code TEXT UNIQUE NOT NULL,
        discount_type TEXT NOT NULL CHECK(discount_type IN ('percentage', 'fixed')),
        discount_value REAL NOT NULL,
        max_uses INTEGER NOT NULL,
        used_count INTEGER DEFAULT 0,
        status TEXT DEFAULT 'active' CHECK(status IN ('active', 'expired', 'fully_used')),
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`, (err) => { if (err) console.error('coupons table error:', err); else console.log('Coupons table ready'); });
        });
    });
}

/**
 * Run lightweight in-place migrations (column additions, data fixes).
 * All operations are safe to run repeatedly.
 */
async function runMigrations(db) {
    const addColumnIfMissing = (table, column, type) =>
        new Promise((res) => {
            db.run(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`, (err) => {
                if (err && !err.message.includes('duplicate column')) {
                    // console.warn(`Migration warning (${table}.${column}):`, err.message);
                }
                res();
            });
        });

    await addColumnIfMissing('orders', 'price', 'REAL DEFAULT NULL');
    await addColumnIfMissing('orders', 'finalPrice', 'REAL DEFAULT NULL');
    await addColumnIfMissing('orders', 'coupon_code', 'TEXT');
    await addColumnIfMissing('admin_users', 'role', "TEXT DEFAULT 'admin'");

    // Services table: ensure service_key, service_name, status exist (for serviceController)
    await addColumnIfMissing('services', 'service_key', 'TEXT');
    await addColumnIfMissing('services', 'service_name', 'TEXT');
    await addColumnIfMissing('services', 'status', "TEXT DEFAULT 'active'");
    await addColumnIfMissing('services', 'updated_at', 'DATETIME DEFAULT CURRENT_TIMESTAMP');
    db.run(`UPDATE services SET service_key = lower(replace(replace(name, ' ', '-'), '_', '-')) WHERE service_key IS NULL OR service_key = ''`, (err) => {});
    db.run(`UPDATE services SET service_name = name WHERE service_name IS NULL OR service_name = ''`, (err) => {});
    db.run(`UPDATE services SET status = CASE WHEN is_active = 1 THEN 'active' ELSE 'inactive' END WHERE status IS NULL OR status = ''`, (err) => {});

    // Notifications migrations
    await addColumnIfMissing('notifications', 'description', 'TEXT');
    await addColumnIfMissing('notifications', 'reference_id', 'TEXT');
    await addColumnIfMissing('notifications', 'order_id', 'TEXT');

    // Messages table columns normalization (if user had old table)
    await addColumnIfMissing('messages', 'fullName', 'TEXT');
    await addColumnIfMissing('messages', 'companyName', 'TEXT');
    await addColumnIfMissing('messages', 'createdAt', 'DATETIME DEFAULT CURRENT_TIMESTAMP');

    // Sync: copy price → finalPrice where finalPrice is null
    db.run(`UPDATE orders SET finalPrice = price WHERE price IS NOT NULL AND finalPrice IS NULL`, (err) => {
        if (!err) console.log('Migration: Synced finalPrice values to price');
    });

    // Sync messages: copy name → fullName, company → companyName, created_at → createdAt if they exist
    db.run(`UPDATE messages SET fullName = name WHERE fullName IS NULL AND name IS NOT NULL`, (err) => { });
    db.run(`UPDATE messages SET companyName = company WHERE companyName IS NULL AND company IS NOT NULL`, (err) => { });
    db.run(`UPDATE messages SET createdAt = created_at WHERE createdAt IS NULL AND created_at IS NOT NULL`, (err) => { });
}

// Helper to normalize message objects from database
function normalizeMessage(msg) {
    if (!msg) return null;
    return {
        ...msg,
        fullName: msg.fullName || msg.name,
        companyName: msg.companyName || msg.company,
        createdAt: msg.createdAt || msg.created_at || msg.date_created,
    };
}

// ─── Higher-level abstraction wrappers ───────────────────────────────────────
// These are used by db/index.js for the abstraction layer.

export const orders = {
    findAll: () => new Promise((resolve, reject) => {
        const db = getDatabase();
        db.all('SELECT * FROM orders ORDER BY date_created DESC', (err, rows) => {
            if (err) reject(err); else resolve(rows || []);
        });
    }),
    findById: (orderId) => new Promise((resolve, reject) => {
        const db = getDatabase();
        db.get('SELECT * FROM orders WHERE order_id = ?', [orderId], (err, row) => {
            if (err) reject(err); else resolve(row || null);
        });
    }),
};

export const admin = {
    findByUsername: (username) => new Promise((resolve, reject) => {
        const db = getDatabase();
        db.get('SELECT * FROM admin_users WHERE username = ?', [username], (err, row) => {
            if (err) reject(err); else resolve(row || null);
        });
    }),
};

export const settings = {
    get: (key) => new Promise((resolve, reject) => {
        const db = getDatabase();
        db.get('SELECT value FROM settings WHERE key = ?', [key], (err, row) => {
            if (err) reject(err); else resolve(row ? row.value : null);
        });
    }),
};

export const services = {
    findAll: () => new Promise((resolve, reject) => {
        const db = getDatabase();
        db.all('SELECT * FROM services ORDER BY sort_order ASC', (err, rows) => {
            if (err) reject(err); else resolve(rows || []);
        });
    }),
};

export const serviceDiscounts = {
    findAll: () => new Promise((resolve, reject) => {
        const db = getDatabase();
        db.all('SELECT * FROM service_discounts ORDER BY service_key', (err, rows) => {
            if (err) reject(err); else resolve(rows || []);
        });
    }),
    findByServiceKey: (serviceKey) => new Promise((resolve, reject) => {
        const db = getDatabase();
        db.get('SELECT * FROM service_discounts WHERE service_key = ? AND enabled = 1', [serviceKey], (err, row) => {
            if (err) reject(err); else resolve(row || null);
        });
    }),
    upsert: (data) => new Promise((resolve, reject) => {
        const db = getDatabase();
        const { service_key, discount_type, discount_value, enabled } = data;
        db.get('SELECT id FROM service_discounts WHERE service_key = ?', [service_key], (err, row) => {
            if (err) return reject(err);
            const val = enabled ? 1 : 0;
            if (row) {
                db.run(
                    'UPDATE service_discounts SET discount_type = ?, discount_value = ?, enabled = ?, updated_at = CURRENT_TIMESTAMP WHERE service_key = ?',
                    [discount_type, discount_value, val, service_key],
                    function (e) {
                        if (e) reject(e);
                        else resolve(row.id);
                    }
                );
            } else {
                db.run(
                    'INSERT INTO service_discounts (service_key, discount_type, discount_value, enabled) VALUES (?, ?, ?, ?)',
                    [service_key, discount_type, discount_value, val],
                    function (e) {
                        if (e) reject(e);
                        else resolve(this.lastID);
                    }
                );
            }
        });
    }),
    deleteByServiceKey: (serviceKey) => new Promise((resolve, reject) => {
        const db = getDatabase();
        db.run('DELETE FROM service_discounts WHERE service_key = ?', [serviceKey], function (err) {
            if (err) reject(err);
            else resolve(this.changes);
        });
    }),
};

export const coupons = {
    findAll: () => new Promise((resolve, reject) => {
        const db = getDatabase();
        db.all('SELECT * FROM coupons ORDER BY created_at DESC', (err, rows) => {
            if (err) reject(err); else resolve(rows || []);
        });
    }),
    findByCode: (code) => new Promise((resolve, reject) => {
        const db = getDatabase();
        db.get('SELECT * FROM coupons WHERE code = ?', [code.trim().toUpperCase()], (err, row) => {
            if (err) reject(err); else resolve(row || null);
        });
    }),
    findById: (id) => new Promise((resolve, reject) => {
        const db = getDatabase();
        db.get('SELECT * FROM coupons WHERE id = ?', [id], (err, row) => {
            if (err) reject(err); else resolve(row || null);
        });
    }),
    create: (data) => new Promise((resolve, reject) => {
        const db = getDatabase();
        const { code, discount_type, discount_value, max_uses } = data;
        const normalizedCode = (code || '').trim().toUpperCase();
        db.run(
            `INSERT INTO coupons (code, discount_type, discount_value, max_uses, used_count, status) VALUES (?, ?, ?, ?, 0, 'active')`,
            [normalizedCode, discount_type, discount_value, max_uses],
            function (err) {
                if (err) reject(err);
                else resolve(this.lastID);
            }
        );
    }),
    delete: (id) => new Promise((resolve, reject) => {
        const db = getDatabase();
        db.run('DELETE FROM coupons WHERE id = ?', [id], function (err) {
            if (err) reject(err);
            else resolve(this.changes);
        });
    }),
    incrementUsed: (id) => new Promise((resolve, reject) => {
        const db = getDatabase();
        db.run(
            'UPDATE coupons SET used_count = used_count + 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
            [id],
            function (err) {
                if (err) reject(err);
                else resolve(this.changes);
            }
        );
    }),
    setStatus: (id, status) => new Promise((resolve, reject) => {
        const db = getDatabase();
        db.run('UPDATE coupons SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [status, id], function (err) {
            if (err) reject(err);
            else resolve(this.changes);
        });
    }),
};

export const messages = {
    findAll: () => new Promise((resolve, reject) => {
        const db = getDatabase();
        // Use created_at for sorting if createdAt might be missing
        db.all('SELECT * FROM messages ORDER BY created_at DESC', (err, rows) => {
            if (err) {
                // Try createdAt if created_at fails
                db.all('SELECT * FROM messages ORDER BY createdAt DESC', (err2, rows2) => {
                    if (err2) reject(err2);
                    else resolve((rows2 || []).map(normalizeMessage));
                });
            } else {
                resolve((rows || []).map(normalizeMessage));
            }
        });
    }),
    findById: (id) => new Promise((resolve, reject) => {
        const db = getDatabase();
        db.get('SELECT * FROM messages WHERE id = ?', [id], (err, row) => {
            if (err) reject(err); else resolve(row ? normalizeMessage(row) : null);
        });
    }),
    create: (data) => new Promise((resolve, reject) => {
        const { fullName, email, companyName, service, message } = data;
        const db = getDatabase();
        // Support both old schema (name) and new schema (fullName)
        db.run(
            "INSERT INTO messages (fullName, name, email, companyName, company, service, message) VALUES (?, ?, ?, ?, ?, ?, ?)",
            [fullName, fullName, email, companyName, companyName, service, message],
            function (err) {
                if (err) {
                    // If some columns don't exist, try the basic ones
                    db.run(
                        "INSERT INTO messages (fullName, email, companyName, service, message) VALUES (?, ?, ?, ?, ?)",
                        [fullName, email, companyName, service, message],
                        function (err2) {
                            if (err2) reject(err2);
                            else resolve(this.lastID);
                        }
                    );
                }
                else resolve(this.lastID);
            }
        );
    }),
    updateStatus: (id, status) => new Promise((resolve, reject) => {
        const db = getDatabase();
        db.run(
            "UPDATE messages SET status = ? WHERE id = ?",
            [status, id],
            function (err) {
                if (err) reject(err);
                else resolve(this.changes);
            }
        );
    }),
    delete: (id) => new Promise((resolve, reject) => {
        const db = getDatabase();
        db.run("DELETE FROM messages WHERE id = ?", [id], function (err) {
            if (err) reject(err);
            else resolve(this.changes);
        });
    }),
};

export const notifications = {
    create: (data) => new Promise((resolve, reject) => {
        const { type, order_id, message, description, reference_id } = data;
        const title = (message || type || 'Notification').toString().slice(0, 255);
        const db = getDatabase();
        db.run(
            "INSERT INTO notifications (type, order_id, message, description, reference_id, title) VALUES (?, ?, ?, ?, ?, ?)",
            [type, order_id, message, description, reference_id, title],
            function (err) {
                if (err) reject(err);
                else resolve(this.lastID);
            }
        );
    }),
    findAll: (filters = {}) => new Promise((resolve, reject) => {
        const { limit = 20, unread_only = true } = filters;
        const db = getDatabase();
        let sql = "SELECT * FROM notifications WHERE 1=1";
        const params = [];

        if (unread_only) {
            sql += " AND is_read = 0";
        }

        sql += " ORDER BY created_at DESC LIMIT ?";
        params.push(parseInt(limit));

        db.all(sql, params, (err, rows) => {
            if (err) reject(err);
            else resolve(rows || []);
        });
    }),
    getUnreadCount: () => new Promise((resolve, reject) => {
        const db = getDatabase();
        db.get("SELECT COUNT(*) as count FROM notifications WHERE is_read = 0", [], (err, row) => {
            if (err) reject(err);
            else resolve(row?.count || 0);
        });
    }),
    markAsRead: (id) => new Promise((resolve, reject) => {
        const db = getDatabase();
        db.run("UPDATE notifications SET is_read = 1 WHERE id = ? AND is_read = 0", [id], function (err) {
            if (err) reject(err);
            else resolve(this.changes);
        });
    }),
    markAllAsRead: () => new Promise((resolve, reject) => {
        const db = getDatabase();
        db.run("UPDATE notifications SET is_read = 1 WHERE is_read = 0", [], function (err) {
            if (err) reject(err);
            else resolve(this.changes);
        });
    }),
};

export default {
    getDatabase,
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
