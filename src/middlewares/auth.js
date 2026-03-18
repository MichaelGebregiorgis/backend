import jwt from "jsonwebtoken";
import crypto from "crypto";
import { getDatabase } from "../db/index.js";

const JWT_SECRET = process.env.JWT_SECRET || "your-secret-key-change-in-production";

/**
 * Hash token for blacklist storage
 */
export function hashToken(token) {
    return crypto.createHash("sha256").update(token).digest("hex");
}

/**
 * Check if token is blacklisted
 */
async function isTokenBlacklisted(tokenHash) {
    try {
        const db = getDatabase();
        const result = await new Promise((resolve, reject) => {
            db.get(
                "SELECT id FROM token_blacklist WHERE token_hash = ? AND expires_at > datetime('now')",
                [tokenHash],
                (err, row) => {
                    if (err) reject(err);
                    else resolve(row);
                }
            );
        });
        return !!result;
    } catch (error) {
        console.error("[AUTH] Error checking token blacklist:", error.message);
        // On error, allow the token (fail open for availability, but log the error)
        return false;
    }
}

/**
 * Verify token middleware with blacklist check
 */
export async function verifyToken(req, res, next) {
    const authHeader = req.headers.authorization;
    const token = authHeader?.split(" ")[1]; // Bearer TOKEN

    if (!token) {
        return res.status(401).json({
            success: false,
            error: "No token provided"
        });
    }

    try {
        // Verify token signature and expiration
        const decoded = jwt.verify(token, JWT_SECRET);

        // Check if token is blacklisted (revoked)
        const tokenHash = hashToken(token);
        const isBlacklisted = await isTokenBlacklisted(tokenHash);

        if (isBlacklisted) {
            return res.status(401).json({
                success: false,
                error: "Token has been revoked. Please log in again."
            });
        }

        // Token is valid and not blacklisted
        req.user = decoded;
        next();
    } catch (error) {
        if (error.name === "TokenExpiredError") {
            return res.status(401).json({
                success: false,
                error: "Token expired. Please log in again."
            });
        } else if (error.name === "JsonWebTokenError") {
            return res.status(401).json({
                success: false,
                error: "Invalid token. Please log in again."
            });
        } else {
            return res.status(401).json({
                success: false,
                error: "Token verification failed. Please log in again."
            });
        }
    }
}

/**
 * Role-based authorization middleware
 * Usage: router.get('/', verifyToken, authorizeRoles('admin', 'manager'), handler)
 */
export function authorizeRoles(...allowedRoles) {
    return (req, res, next) => {
        if (!req.user) {
            return res.status(401).json({ success: false, error: "User not authenticated" });
        }

        // If the user's role isn't defined, we could either allow or deny. Let's assume default role is 'admin' for existing users.
        const userRole = req.user.role || 'admin';

        if (!allowedRoles.includes(userRole)) {
            return res.status(403).json({
                success: false,
                error: `Access denied. Requires one of the following roles: ${allowedRoles.join(', ')}`
            });
        }

        next();
    };
}

export const requireAdmin = authorizeRoles('admin');
