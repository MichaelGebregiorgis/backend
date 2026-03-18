import { getDatabase } from "../db/index.js";

// Get all services with their status
export async function getAllServices(req, res) {
  try {
    const db = getDatabase();
    // If this is a public request (no auth), only return active and coming_soon services
    const isPublic = !req.user;
    const query = isPublic
      ? "SELECT * FROM services WHERE status IN ('active', 'coming_soon') ORDER BY service_name"
      : "SELECT * FROM services ORDER BY service_name";
    
    const services = await new Promise((resolve, reject) => {
      db.all(query, [], (err, rows) => {
        if (err) reject(err);
        else resolve(rows);
      });
    });

    res.json({ success: true, services });
  } catch (error) {
    console.error("Error fetching services:", error);
    res.status(500).json({ error: "Failed to fetch services", details: error.message });
  }
}

// Get service by key
export async function getServiceByKey(req, res) {
  try {
    const { key } = req.params;
    const db = getDatabase();
    const service = await new Promise((resolve, reject) => {
      db.get("SELECT * FROM services WHERE service_key = ?", [key], (err, row) => {
        if (err) reject(err);
        else resolve(row);
      });
    });

    if (!service) {
      return res.status(404).json({ error: "Service not found" });
    }

    res.json({ success: true, service });
  } catch (error) {
    console.error("Error fetching service:", error);
    res.status(500).json({ error: "Failed to fetch service", details: error.message });
  }
}

// Update service status
export async function updateServiceStatus(req, res) {
  try {
    const { id } = req.params;
    const { status } = req.body;

    if (!["active", "coming_soon", "inactive"].includes(status)) {
      return res.status(400).json({ error: "Invalid status. Must be 'active', 'coming_soon', or 'inactive'" });
    }

    const db = getDatabase();
    await new Promise((resolve, reject) => {
      db.run(
        "UPDATE services SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
        [status, id],
        function (err) {
          if (err) reject(err);
          else resolve(this.changes);
        }
      );
    });

    res.json({ success: true, message: "Service status updated" });
  } catch (error) {
    console.error("Error updating service status:", error);
    res.status(500).json({ error: "Failed to update service status", details: error.message });
  }
}

// Bulk update service statuses
export async function bulkUpdateServiceStatuses(req, res) {
  try {
    const { updates } = req.body; // Array of { id, status }

    if (!Array.isArray(updates)) {
      return res.status(400).json({ error: "Updates must be an array" });
    }

    const db = getDatabase();
    const promises = updates.map((update) => {
      if (!["active", "coming_soon", "inactive"].includes(update.status)) {
        throw new Error(`Invalid status for service ${update.id}`);
      }
      return new Promise((resolve, reject) => {
        db.run(
          "UPDATE services SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
          [update.status, update.id],
          function (err) {
            if (err) reject(err);
            else resolve();
          }
        );
      });
    });

    await Promise.all(promises);

    res.json({ success: true, message: "Service statuses updated" });
  } catch (error) {
    console.error("Error bulk updating service statuses:", error);
    res.status(500).json({ error: "Failed to update service statuses", details: error.message });
  }
}

