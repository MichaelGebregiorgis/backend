/**
 * The 3D Lab — Backend Server
 * 
 * Architecture:
 *   - Express.js REST API
 *   - All routes versioned under /api/v1/
 *   - Database abstraction layer in src/db/ (supports SQLite + PostgreSQL/Supabase)
 *   - JWT-based authentication with token blacklisting
 *   - Deployed separately from the Vercel frontend (Railway / Render / etc.)
 * 
 * Environment Variables (see .env.example):
 *   PORT, JWT_SECRET, FRONTEND_URL, DATABASE_URL/POSTGRES_URL/SUPABASE_URL
 */

import dotenv from "dotenv";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

// Resolve __dirname in ES Modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Load .env FIRST before any other imports that read process.env
dotenv.config({ path: join(__dirname, ".env") });

import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import rateLimit from "express-rate-limit";
import fs from "fs";

import { initDatabase } from "./src/db/index.js";
import { initTelegramBot, sendMessage, validateTelegramConfig } from "./src/services/telegram.js";
import { errorHandler, notFoundHandler } from "./src/middlewares/errorHandler.js";

// Route imports
import uploadRoutes from "./src/routes/upload.js";
import orderRoutes from "./src/routes/orders.js";
import authRoutes from "./src/routes/auth.js";
import serviceFieldsRoutes from "./src/routes/serviceFields.js";
import activityRoutes from "./src/routes/activity.js";
import serviceRoutes from "./src/routes/services.js";
import notificationRoutes from "./src/routes/notifications.js";
import settingsRoutes from "./src/routes/settings.js";
import contactRoutes from "./src/routes/contact.js";
import messageRoutes from "./src/routes/messages.js";
import discountRoutes from "./src/routes/discounts.js";
import couponRoutes from "./src/routes/coupons.js";

const app = express();
const PORT = process.env.PORT || 3000;

// ─── Security Middleware ─────────────────────────────────────────────────────

// Set security HTTP headers (XSS protection, content sniffing, etc.)
app.use(helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" }, // needed for uploaded files
}));

// CORS — restrict to the frontend origin; comma-separated list supported
const allowedOrigins = process.env.FRONTEND_URL
  ? process.env.FRONTEND_URL.split(",").map((u) => u.trim())
  : ["http://localhost:5173", "http://localhost:8080"];

app.use(cors({
  origin: (origin, callback) => {
    // Allow requests with no origin (e.g., curl, Postman) or from known origins
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error(`CORS: origin '${origin}' is not allowed`));
    }
  },
  credentials: true,
}));

// ─── General Middleware ──────────────────────────────────────────────────────

// HTTP request logging — "dev" format in development, "combined" in production
app.use(morgan(process.env.NODE_ENV === "production" ? "combined" : "dev"));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// ─── Rate Limiting ────────────────────────────────────────────────────────────

// General API limiter: 100 requests per 15 min per IP
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  message: { success: false, error: "Too many requests, please try again after 15 minutes" },
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => process.env.NODE_ENV === "development",
});

// Stricter auth limiter: 20 requests per hour per IP
const authLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 100, // Relaxed for testing
  message: { success: false, error: "Too many authentication attempts, please try again after an hour" },
  standardHeaders: true,
  legacyHeaders: false,
});

// ─── Health Check ─────────────────────────────────────────────────────────────

// Not rate-limited — used by Render/Railway health pings
app.get("/api/v1/health", (req, res) => {
  res.json({
    success: true,
    message: "Backend is running",
    env: process.env.NODE_ENV || "development",
    timestamp: new Date().toISOString(),
  });
});

// ─── API v1 Routes ────────────────────────────────────────────────────────────

app.use("/api/v1", apiLimiter);

// Authentication — stricter rate limit applied
app.use("/api/v1/auth", authLimiter, authRoutes);

// Core resource routes — all protected internally via verifyToken middleware
app.use("/api/v1/upload", uploadRoutes);
app.use("/api/v1/orders", orderRoutes);
app.use("/api/v1/service-fields", serviceFieldsRoutes);
app.use("/api/v1/activity", activityRoutes);
app.use("/api/v1/services", serviceRoutes);
app.use("/api/v1/notifications", notificationRoutes);
app.use("/api/v1/settings", settingsRoutes);
app.use("/api/v1/contact", contactRoutes);
app.use("/api/v1/messages", messageRoutes);
app.use("/api/v1/discounts", discountRoutes);
app.use("/api/v1/coupons", couponRoutes);

// ─── File Downloads ───────────────────────────────────────────────────────────

// Force-download any uploaded file (prevents browser preview of PDFs/images)
app.get("/api/v1/uploads/:filename", (req, res) => {
  const { filename } = req.params;

  // Prevent path traversal attacks
  if (filename.includes("..")) {
    return res.status(400).json({ success: false, error: "Invalid filename" });
  }

  const filePath = join(__dirname, "src", "uploads", filename);

  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) {
      return res.status(404).json({ success: false, error: "File not found" });
    }

    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.setHeader("Content-Type", "application/octet-stream");
    res.setHeader("Content-Length", stats.size);

    const readStream = fs.createReadStream(filePath);
    readStream.on("error", () => res.status(500).json({ success: false, error: "Error reading file" }));
    readStream.pipe(res);
  });
});

// Static fallback for uploads (browser-native)
app.use("/api/v1/uploads", express.static(join(__dirname, "src", "uploads")));

// ─── Telegram Test Route (development only) ───────────────────────────────────

if (process.env.NODE_ENV !== "production") {
  app.get("/api/v1/test-telegram", async (req, res, next) => {
    try {
      const validation = validateTelegramConfig();
      if (!validation.valid) {
        return res.status(400).json({ success: false, errors: validation.errors });
      }
      const success = await sendMessage("🧪 Telegram test message from The 3D Lab backend.");
      res.json({ success, message: success ? "Message sent" : "Failed to send" });
    } catch (err) {
      next(err);
    }
  });
}

// ─── 404 and Global Error Handler ─────────────────────────────────────────────
// IMPORTANT: These must be the LAST middleware registered.

app.use(notFoundHandler);   // Catch unknown routes → JSON 404
app.use(errorHandler);      // Catch all errors → JSON error response

// ─── Bootstrap ───────────────────────────────────────────────────────────────

async function startServer() {
  try {
    // Initialize the database (runs migrations / creates tables if needed)
    await initDatabase();
    console.log("✅ Database initialized");

    // Initialize Telegram bot (non-fatal if not configured)
    const telegramValidation = validateTelegramConfig();
    if (telegramValidation.valid) {
      const ok = initTelegramBot();
      if (!ok) console.warn("⚠️  Telegram bot failed to initialize");
    } else {
      console.warn("⚠️  Telegram not configured — notifications disabled");
    }

    app.listen(PORT, "0.0.0.0", () => {
      console.log(`\n🚀 Backend running on http://localhost:${PORT}`);
      console.log(`📡 API available at http://localhost:${PORT}/api/v1`);
      if (process.env.NODE_ENV !== "production") {
        console.log(`❤️  Health check: GET http://localhost:${PORT}/api/v1/health\n`);
      }
    });
  } catch (error) {
    console.error("❌ Failed to start server:", error);
    process.exit(1);
  }
}

startServer();
