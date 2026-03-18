import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import crypto from "crypto";
import { getDatabase } from "../db/index.js";
import { hashToken } from "../middlewares/auth.js";

const JWT_SECRET = process.env.JWT_SECRET || "your-secret-key-change-in-production";
// Reduced to 1 hour for better security (was 7d)
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || "1h";

// Login
export async function login(req, res) {
  try {
    const { username, password } = req.body;

    if (!username || !password) {
      return res.status(400).json({ error: "Username and password are required" });
    }

    const db = getDatabase();

    const user = await new Promise((resolve, reject) => {
      db.get("SELECT * FROM admin_users WHERE username = ?", [username], (err, row) => {
        if (err) reject(err);
        else resolve(row);
      });
    });

    if (!user) {
      return res.status(401).json({ error: "Invalid credentials" });
    }

    const isValidPassword = await bcrypt.compare(password, user.password_hash);
    if (!isValidPassword) {
      return res.status(401).json({ error: "Invalid credentials" });
    }

    const token = jwt.sign({ id: user.id, username: user.username }, JWT_SECRET, {
      expiresIn: JWT_EXPIRES_IN,
    });

    res.json({
      success: true,
      token,
      user: { id: user.id, username: user.username },
    });
  } catch (error) {
    console.error("Login error:", error);
    res.status(500).json({ error: "Login failed", details: error.message });
  }
}

// Register (for initial admin setup)
export async function register(req, res) {
  try {
    const { username, password } = req.body;

    if (!username || !password) {
      return res.status(400).json({ error: "Username and password are required" });
    }

    if (password.length < 6) {
      return res.status(400).json({ error: "Password must be at least 6 characters" });
    }

    const db = getDatabase();

    // Check if user exists
    const existingUser = await new Promise((resolve, reject) => {
      db.get("SELECT * FROM admin_users WHERE username = ?", [username], (err, row) => {
        if (err) reject(err);
        else resolve(row);
      });
    });

    if (existingUser) {
      return res.status(400).json({ error: "Username already exists" });
    }

    // Hash password
    const password_hash = await bcrypt.hash(password, 10);

    // Create user
    await new Promise((resolve, reject) => {
      db.run(
        "INSERT INTO admin_users (username, password_hash) VALUES (?, ?)",
        [username, password_hash],
        function (err) {
          if (err) reject(err);
          else resolve(this.lastID);
        }
      );
    });

    res.status(201).json({ success: true, message: "Admin user created successfully" });
  } catch (error) {
    console.error("Registration error:", error);
    res.status(500).json({ error: "Registration failed", details: error.message });
  }
}


// Verify endpoint - returns decoded user if token is valid
export function verify(req, res) {
  // verifyToken middleware already attaches req.user
  if (!req.user) {
    return res.status(401).json({ success: false, error: "Not authenticated" });
  }
  res.json({ success: true, user: req.user });
}

/**
 * Logout - blacklist the token
 */
export async function logout(req, res) {
  try {
    const authHeader = req.headers.authorization;
    const token = authHeader?.split(" ")[1]; // Bearer TOKEN

    if (!token) {
      return res.status(400).json({
        success: false,
        error: "No token provided"
      });
    }

    try {
      // Verify token to get expiration time
      const decoded = jwt.verify(token, JWT_SECRET);

      // Hash the token for storage
      const tokenHash = hashToken(token);

      // Get token expiration time
      const expiresAt = new Date(decoded.exp * 1000).toISOString();

      // Add token to blacklist
      const db = getDatabase();
      await new Promise((resolve, reject) => {
        db.run(
          "INSERT OR IGNORE INTO token_blacklist (token_hash, expires_at) VALUES (?, ?)",
          [tokenHash, expiresAt],
          function (err) {
            if (err) {
              // If token already blacklisted, that's fine
              if (err.message.includes("UNIQUE constraint")) {
                resolve();
              } else {
                reject(err);
              }
            } else {
              resolve();
            }
          }
        );
      });

      res.json({
        success: true,
        message: "Logged out successfully"
      });
    } catch (error) {
      // Even if token is invalid/expired, we still return success
      // This prevents information leakage about token validity
      if (error.name === "TokenExpiredError" || error.name === "JsonWebTokenError") {
        res.json({
          success: true,
          message: "Logged out successfully"
        });
      } else {
        throw error;
      }
    }
  } catch (error) {
    console.error("Logout error:", error);
    res.status(500).json({
      success: false,
      error: "Failed to logout",
      details: error.message
    });
  }
}

// Change password
export async function changePassword(req, res) {
  try {
    if (!req.user || !req.user.id) {
      return res.status(401).json({ success: false, error: "Authentication required" });
    }

    const { currentPassword, newPassword, confirmPassword } = req.body;

    // Validation
    if (!currentPassword || !newPassword || !confirmPassword) {
      return res.status(400).json({
        success: false,
        error: "Current password, new password, and confirmation are required"
      });
    }

    if (newPassword !== confirmPassword) {
      return res.status(400).json({
        success: false,
        error: "New passwords do not match"
      });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({
        success: false,
        error: "New password must be at least 6 characters long"
      });
    }

    if (currentPassword === newPassword) {
      return res.status(400).json({
        success: false,
        error: "New password must be different from current password"
      });
    }

    const db = getDatabase();

    // Get current user
    const user = await new Promise((resolve, reject) => {
      db.get("SELECT * FROM admin_users WHERE id = ?", [req.user.id], (err, row) => {
        if (err) reject(err);
        else resolve(row);
      });
    });

    if (!user) {
      return res.status(404).json({ success: false, error: "User not found" });
    }

    // Verify current password
    const isValidPassword = await bcrypt.compare(currentPassword, user.password_hash);
    if (!isValidPassword) {
      return res.status(401).json({
        success: false,
        error: "Current password is incorrect"
      });
    }

    // Hash new password
    const newPasswordHash = await bcrypt.hash(newPassword, 10);

    // Update password
    await new Promise((resolve, reject) => {
      db.run(
        "UPDATE admin_users SET password_hash = ? WHERE id = ?",
        [newPasswordHash, req.user.id],
        function (err) {
          if (err) reject(err);
          else resolve(this.changes);
        }
      );
    });

    res.json({
      success: true,
      message: "Password changed successfully"
    });
  } catch (error) {
    console.error("Password change error:", error);
    res.status(500).json({
      success: false,
      error: "Failed to change password",
      details: error.message
    });
  }
}

