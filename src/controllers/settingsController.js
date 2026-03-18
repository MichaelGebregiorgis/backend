import { getDatabase } from "../db/index.js";

/**
 * Get all settings
 */
export async function getSettings(req, res) {
  try {
    const db = getDatabase();

    const settings = await new Promise((resolve, reject) => {
      db.all("SELECT key, value FROM settings", [], (err, rows) => {
        if (err) reject(err);
        else resolve(rows || []);
      });
    });

    // Convert array to object for easier access
    const settingsObj = {};
    settings.forEach((setting) => {
      // Convert string booleans to actual booleans
      if (setting.value === "true") {
        settingsObj[setting.key] = true;
      } else if (setting.value === "false") {
        settingsObj[setting.key] = false;
      } else {
        settingsObj[setting.key] = setting.value;
      }
    });

    res.json({ success: true, settings: settingsObj });
  } catch (error) {
    console.error("Error fetching settings:", error);
    res.status(500).json({ error: "Failed to fetch settings", details: error.message });
  }
}

/**
 * Get a specific setting by key
 */
export async function getSetting(req, res) {
  try {
    const { key } = req.params;
    const db = getDatabase();

    const setting = await new Promise((resolve, reject) => {
      db.get("SELECT key, value FROM settings WHERE key = ?", [key], (err, row) => {
        if (err) reject(err);
        else resolve(row);
      });
    });

    if (!setting) {
      return res.status(404).json({ error: "Setting not found" });
    }

    // Convert string boolean to actual boolean
    let value = setting.value;
    if (value === "true") {
      value = true;
    } else if (value === "false") {
      value = false;
    }

    res.json({ success: true, key: setting.key, value });
  } catch (error) {
    console.error("Error fetching setting:", error);
    res.status(500).json({ error: "Failed to fetch setting", details: error.message });
  }
}

/**
 * Update a setting
 */
export async function updateSetting(req, res) {
  try {
    const { key, value } = req.body;

    if (!key) {
      return res.status(400).json({ error: "Setting key is required" });
    }

    if (value === undefined || value === null) {
      return res.status(400).json({ error: "Setting value is required" });
    }

    const db = getDatabase();

    // Convert value to string for storage
    const stringValue = typeof value === "boolean" ? String(value) : String(value);

    // Check if setting exists
    const existing = await new Promise((resolve, reject) => {
      db.get("SELECT key FROM settings WHERE key = ?", [key], (err, row) => {
        if (err) reject(err);
        else resolve(row);
      });
    });

    if (existing) {
      // Update existing setting
      await new Promise((resolve, reject) => {
        db.run(
          "UPDATE settings SET value = ?, updated_at = CURRENT_TIMESTAMP WHERE key = ?",
          [stringValue, key],
          function (err) {
            if (err) reject(err);
            else resolve(this.changes);
          }
        );
      });
    } else {
      // Insert new setting
      await new Promise((resolve, reject) => {
        db.run(
          "INSERT INTO settings (key, value) VALUES (?, ?)",
          [key, stringValue],
          function (err) {
            if (err) reject(err);
            else resolve(this.lastID);
          }
        );
      });
    }

    // Return the updated value (convert boolean strings back to booleans)
    let returnValue = stringValue;
    if (stringValue === "true") {
      returnValue = true;
    } else if (stringValue === "false") {
      returnValue = false;
    }

    res.json({
      success: true,
      message: "Setting updated successfully",
      key,
      value: returnValue,
    });
  } catch (error) {
    console.error("Error updating setting:", error);
    res.status(500).json({ error: "Failed to update setting", details: error.message });
  }
}

/**
 * Update multiple settings at once
 */
export async function updateSettings(req, res) {
  try {
    const { settings } = req.body;

    if (!settings || typeof settings !== "object") {
      return res.status(400).json({ error: "Settings object is required" });
    }

    const db = getDatabase();
    const updated = {};

    for (const [key, value] of Object.entries(settings)) {
      const stringValue = typeof value === "boolean" ? String(value) : String(value);

      // Check if setting exists
      const existing = await new Promise((resolve, reject) => {
        db.get("SELECT key FROM settings WHERE key = ?", [key], (err, row) => {
          if (err) reject(err);
          else resolve(row);
        });
      });

      if (existing) {
        // Update existing setting
        await new Promise((resolve, reject) => {
          db.run(
            "UPDATE settings SET value = ?, updated_at = CURRENT_TIMESTAMP WHERE key = ?",
            [stringValue, key],
            function (err) {
              if (err) reject(err);
              else resolve(this.changes);
            }
          );
        });
      } else {
        // Insert new setting
        await new Promise((resolve, reject) => {
          db.run(
            "INSERT INTO settings (key, value) VALUES (?, ?)",
            [key, stringValue],
            function (err) {
              if (err) reject(err);
              else resolve(this.lastID);
            }
          );
        });
      }

      // Convert back to boolean if needed
      let returnValue = stringValue;
      if (stringValue === "true") {
        returnValue = true;
      } else if (stringValue === "false") {
        returnValue = false;
      }
      updated[key] = returnValue;
    }

    res.json({
      success: true,
      message: "Settings updated successfully",
      settings: updated,
    });
  } catch (error) {
    console.error("Error updating settings:", error);
    res.status(500).json({ error: "Failed to update settings", details: error.message });
  }
}

