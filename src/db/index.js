/**
 * Database Entry Point — Abstraction Layer
 * 
 * This module selects the correct database implementation
 * based on environment variables:
 * 
 *   • POSTGRES_URL, DATABASE_URL, or SUPABASE_URL set → PostgreSQL (Supabase)
 *   • None set → SQLite (local development)
 * 
 * Controllers import from here, never directly from sqlite.js or postgres.js.
 * 
 * Usage:
 *   import { getDatabase, initDatabase } from '../db/index.js';
 *   import { orders, admin, settings, services } from '../db/index.js';
 */

import dotenv from 'dotenv';
dotenv.config();

// Detect which DB to use
const usePostgres = !!(
  process.env.POSTGRES_URL ||
  process.env.DATABASE_URL ||
  process.env.SUPABASE_URL
);

let dbModule;

if (usePostgres) {
  console.log('🔗 Database: PostgreSQL / Supabase');
  dbModule = await import('./postgres.js');
} else {
  console.log('🔗 Database: SQLite (local)');
  dbModule = await import('./sqlite.js');
}

// ── Exports ──────────────────────────────────────────────────────────────────

/**
 * Initialize the database (create tables, run migrations).
 * Call this once at server startup in server.js.
 */
export const initDatabase = dbModule.initDatabase;

/**
 * Low-level database handle.
 * For SQLite: returns the sqlite3.Database instance.
 * For Postgres: not available — use query() instead.
 * 
 * Note: Prefer using the higher-level exports below (orders, admin, etc.)
 * for code that needs to be portable between SQLite and Postgres.
 */
export const getDatabase = dbModule.getDatabase || (() => {
  throw new Error('getDatabase() is not available with PostgreSQL. Use the orders/admin/settings abstractions instead, or import query() from postgres.js.');
});

// Higher-level abstraction objects
export const orders = dbModule.orders;
export const admin = dbModule.admin;
export const settings = dbModule.settings;
export const services = dbModule.services;
export const serviceDiscounts = dbModule.serviceDiscounts || null;
export const coupons = dbModule.coupons || null;
export const messages = dbModule.messages;
export const notifications = dbModule.notifications;

// Named default export for compatibility
export default {
  initDatabase,
  getDatabase,
  orders,
  admin,
  settings,
  services,
  serviceDiscounts,
  coupons,
  messages,
  notifications,
};
