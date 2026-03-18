import { getDatabase } from "../db/index.js";
import { logActivity } from "./activityController.js";

// Bulk update order statuses
export async function bulkUpdateStatus(req, res) {
  try {
    const { order_ids, status, message } = req.body;

    if (!order_ids || !Array.isArray(order_ids) || order_ids.length === 0) {
      return res.status(400).json({ error: "order_ids array is required" });
    }

    if (!status) {
      return res.status(400).json({ error: "Status is required" });
    }

    const validStatuses = ["pending", "in_progress", "completed", "cancelled"];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ error: `Invalid status. Must be one of: ${validStatuses.join(", ")}` });
    }

    const db = getDatabase();
    const placeholders = order_ids.map(() => "?").join(",");

    // Update orders
    await new Promise((resolve, reject) => {
      db.run(
        `UPDATE orders SET status = ? WHERE order_id IN (${placeholders})`,
        [status, ...order_ids],
        function (err) {
          if (err) reject(err);
          else resolve();
        }
      );
    });

    // Add order updates for each order
    const updatePromises = order_ids.map((orderId) =>
      new Promise((resolve, reject) => {
        db.run(
          "INSERT INTO order_updates (order_id, status, message) VALUES (?, ?, ?)",
          [orderId, status, message || `Bulk status update to ${status}`],
          (err) => {
            if (err) reject(err);
            else resolve();
          }
        );
      })
    );

    await Promise.all(updatePromises);

    // Log activity
    if (req.user) {
      try {
        await logActivity(
          req.user.id,
          "bulk_status_update",
          null,
          { order_ids, status, count: order_ids.length }
        );
      } catch (err) {
        console.error("Failed to log activity:", err);
      }
    }

    res.json({
      success: true,
      message: `Updated ${order_ids.length} order(s) to ${status}`,
      updated_count: order_ids.length,
    });
  } catch (error) {
    console.error("Error in bulk update:", error);
    res.status(500).json({ error: "Failed to update orders", details: error.message });
  }
}

// Bulk delete orders
export async function bulkDeleteOrders(req, res) {
  try {
    const { order_ids } = req.body;

    if (!order_ids || !Array.isArray(order_ids) || order_ids.length === 0) {
      return res.status(400).json({ error: "order_ids array is required" });
    }

    const db = getDatabase();
    const placeholders = order_ids.map(() => "?").join(",");

    // Delete dependent records first
    await new Promise((resolve, reject) => {
      db.run(`DELETE FROM order_updates WHERE order_id IN (${placeholders})`, order_ids, (err) => {
        if (err) reject(err); else resolve();
      });
    });

    await new Promise((resolve, reject) => {
      db.run(`DELETE FROM order_tags WHERE order_id IN (${placeholders})`, order_ids, (err) => {
        if (err) reject(err); else resolve();
      });
    });

    await new Promise((resolve, reject) => {
      db.run(`DELETE FROM notifications WHERE order_id IN (${placeholders})`, order_ids, (err) => {
        if (err) reject(err); else resolve();
      });
    });

    // Delete orders
    await new Promise((resolve, reject) => {
      db.run(`DELETE FROM orders WHERE order_id IN (${placeholders})`, order_ids, function (err) {
        if (err) reject(err);
        else resolve();
      });
    });

    if (req.user) {
      try {
        await logActivity(
          req.user.id,
          "bulk_order_deletion",
          null,
          { order_ids, count: order_ids.length }
        );
      } catch (err) {
        console.error("Failed to log activity:", err);
      }
    }

    res.json({
      success: true,
      message: `Deleted ${order_ids.length} order(s)`,
      deleted_count: order_ids.length,
    });
  } catch (error) {
    console.error("Error in bulk delete:", error);
    res.status(500).json({ error: "Failed to delete orders", details: error.message });
  }
}

