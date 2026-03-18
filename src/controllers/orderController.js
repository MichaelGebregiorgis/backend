import { getDatabase } from "../db/index.js";
import { logActivity } from "./activityController.js";
import { notifyPriceUpdate, notifyStatusUpdate } from "../services/telegram.js";
import { subDays, subWeeks, subMonths, startOfDay } from "date-fns";

// Get all orders with optional filters
export async function getAllOrders(req, res) {
  try {
    const { status, service_type, timeframe, limit = 100, offset = 0 } = req.query;
    const db = getDatabase();

    let sql = "SELECT * FROM orders WHERE 1=1";
    const params = [];

    if (status) {
      sql += " AND status = ?";
      params.push(status);
    }

    if (service_type) {
      sql += " AND service_type = ?";
      params.push(service_type);
    }

    if (timeframe) {
      const now = new Date();
      let startDate;

      switch (timeframe) {
        case "today":
          startDate = startOfDay(now);
          break;
        case "week":
          startDate = subWeeks(now, 1);
          break;
        case "month":
          startDate = subMonths(now, 1);
          break;
        default:
          startDate = null;
      }

      if (startDate) {
        sql += " AND date_created >= ?";
        params.push(startDate.toISOString());
      }
    }

    sql += " ORDER BY date_created DESC LIMIT ? OFFSET ?";
    params.push(parseInt(limit), parseInt(offset));

    const orders = await new Promise((resolve, reject) => {
      db.all(sql, params, (err, rows) => {
        if (err) reject(err);
        else resolve(rows);
      });
    });

    // Parse JSON fields and include price/finalPrice
    const parsedOrders = orders.map((order) => {
      let orderPrice = null;
      let orderFinalPrice = null;

      try {
        orderPrice = order.price !== null && order.price !== undefined ? parseFloat(order.price) : null;
      } catch (e) {
        orderPrice = null;
      }

      try {
        orderFinalPrice = order.finalPrice !== null && order.finalPrice !== undefined ? parseFloat(order.finalPrice) : null;
      } catch (e) {
        orderFinalPrice = null;
      }

      const effectivePrice = orderFinalPrice !== null ? orderFinalPrice : orderPrice;

      return {
        ...order,
        details: order.details ? JSON.parse(order.details) : null,
        service_fields: order.service_fields ? JSON.parse(order.service_fields) : null,
        file_paths: order.file_paths ? JSON.parse(order.file_paths) : [],
        finalPrice: effectivePrice,
        price: effectivePrice, // Use finalPrice if available, fallback to price
      };
    });

    res.json({ success: true, orders: parsedOrders, count: parsedOrders.length });
  } catch (error) {
    console.error("Error fetching orders:", error);
    res.status(500).json({ error: "Failed to fetch orders", details: error.message });
  }
}

// Get single order by ID
export async function getOrderById(req, res) {
  try {
    const { id } = req.params;
    const db = getDatabase();

    const order = await new Promise((resolve, reject) => {
      db.get("SELECT * FROM orders WHERE order_id = ?", [id], (err, row) => {
        if (err) reject(err);
        else resolve(row);
      });
    });

    if (!order) {
      return res.status(404).json({ error: "Order not found" });
    }

    // Get order updates
    const updates = await new Promise((resolve, reject) => {
      db.all(
        "SELECT * FROM order_updates WHERE order_id = ? ORDER BY timestamp DESC",
        [id],
        (err, rows) => {
          if (err) reject(err);
          else resolve(rows);
        }
      );
    });

    // Parse JSON fields and include price/finalPrice
    let orderPrice = null;
    let orderFinalPrice = null;

    try {
      orderPrice = order.price !== null && order.price !== undefined ? parseFloat(order.price) : null;
    } catch (e) {
      orderPrice = null;
    }

    try {
      orderFinalPrice = order.finalPrice !== null && order.finalPrice !== undefined ? parseFloat(order.finalPrice) : null;
    } catch (e) {
      orderFinalPrice = null;
    }

    const effectivePrice = orderFinalPrice !== null ? orderFinalPrice : orderPrice;

    const parsedOrder = {
      ...order,
      details: order.details ? JSON.parse(order.details) : null,
      service_fields: order.service_fields ? JSON.parse(order.service_fields) : null,
      file_paths: order.file_paths ? JSON.parse(order.file_paths) : [],
      updates: updates,
      finalPrice: effectivePrice,
      price: effectivePrice,
    };

    res.json({ success: true, order: parsedOrder });
  } catch (error) {
    console.error("Error fetching order:", error);
    res.status(500).json({ error: "Failed to fetch order", details: error.message });
  }
}

// Update order status
export async function updateOrderStatus(req, res) {
  try {
    const { id } = req.params;
    const { status, message } = req.body;

    if (!status) {
      return res.status(400).json({ error: "Status is required" });
    }

    const validStatuses = ["pending", "in_progress", "completed", "cancelled"];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ error: `Invalid status. Must be one of: ${validStatuses.join(", ")}` });
    }

    const db = getDatabase();

    const oldOrder = await new Promise((resolve, reject) => {
      db.get("SELECT status FROM orders WHERE order_id = ?", [id], (err, row) => {
        if (err) reject(err);
        else resolve(row);
      });
    });

    if (!oldOrder) {
      return res.status(404).json({ error: "Order not found" });
    }

    const oldStatus = oldOrder.status;

    await new Promise((resolve, reject) => {
      db.run("UPDATE orders SET status = ? WHERE order_id = ?", [status, id], function (err) {
        if (err) reject(err);
        else resolve();
      });
    });

    await new Promise((resolve, reject) => {
      db.run(
        "INSERT INTO order_updates (order_id, status, message) VALUES (?, ?, ?)",
        [id, status, message || `Status updated to ${status}`],
        (err) => {
          if (err) reject(err);
          else resolve();
        }
      );
    });

    if (req.user) {
      try {
        await logActivity(req.user.id, "status_update", id, { status, message });
      } catch (err) {
        console.error("Failed to log activity:", err);
      }
    }

    notifyStatusUpdate(id, status, oldStatus, message).catch((err) => {
      console.error("[STATUS UPDATE] Telegram notification failed:", err);
    });

    res.json({ success: true, message: "Order status updated" });
  } catch (error) {
    console.error("Error updating order status:", error);
    res.status(500).json({ error: "Failed to update order status", details: error.message });
  }
}

// Update order price
export async function updateOrderPrice(req, res) {
  try {
    if (!req.user || !req.user.id) {
      return res.status(401).json({ success: false, error: "Authentication required" });
    }

    const { id } = req.params;
    let { price, finalPrice: finalPriceFromBody } = req.body;
    let priceValue = finalPriceFromBody !== undefined ? finalPriceFromBody : price;

    let finalPrice = null;
    if (priceValue !== null && priceValue !== undefined && priceValue !== '') {
      const numPrice = parseFloat(priceValue);
      if (isNaN(numPrice)) {
        return res.status(400).json({ success: false, error: "Price must be a valid number" });
      }
      finalPrice = numPrice;
    }

    const db = getDatabase();

    await new Promise((resolve, reject) => {
      db.run(
        "UPDATE orders SET finalPrice = ?, price = ? WHERE order_id = ?",
        [finalPrice, finalPrice, id],
        function (err) {
          if (err) reject(err);
          else if (this.changes === 0) reject(new Error("Order not found"));
          else resolve();
        }
      );
    });

    if (req.user && req.user.id) {
      await logActivity(req.user.id, "price_updated", id, { finalPrice, previous_price: null });
    }

    if (finalPrice !== null) {
      notifyPriceUpdate(id, finalPrice, null, "ETB").catch(err => console.error(err));
    }

    res.json({ success: true, message: "Order price updated successfully", finalPrice });
  } catch (error) {
    console.error("Error updating order price:", error);
    res.status(500).json({ success: false, error: "Failed to update order price", details: error.message });
  }
}

// Add notes to order
export async function addOrderNotes(req, res) {
  try {
    const { id } = req.params;
    const { notes, admin_notes } = req.body;
    const db = getDatabase();

    const updates = [];
    const params = [];
    if (notes !== undefined) { updates.push("notes = ?"); params.push(notes); }
    if (admin_notes !== undefined) { updates.push("admin_notes = ?"); params.push(admin_notes); }

    if (updates.length === 0) return res.status(400).json({ error: "No notes provided" });

    params.push(id);
    await new Promise((resolve, reject) => {
      db.run(`UPDATE orders SET ${updates.join(", ")} WHERE order_id = ?`, params, function (err) {
        if (err) reject(err);
        else if (this.changes === 0) reject(new Error("Order not found"));
        else resolve();
      });
    });

    if (req.user) await logActivity(req.user.id, "notes_updated", id, { admin_notes: !!admin_notes, notes: !!notes });

    res.json({ success: true, message: "Notes updated" });
  } catch (error) {
    console.error("Error updating notes:", error);
    res.status(500).json({ error: "Failed to update notes", details: error.message });
  }
}

// Safe numeric value from query row (SQLite returns null for SUM when no rows)
function safeNum(row, key) {
  const v = row && row[key];
  if (v === null || v === undefined) return 0;
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

// Get order summary/statistics (fault-tolerant when orders table is empty)
export async function getOrderSummary(req, res) {
  try {
    const db = getDatabase();
    const row = await new Promise((resolve, reject) => {
      db.get(
        `SELECT 
          COUNT(*) as total,
          COALESCE(SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END), 0) as pending,
          COALESCE(SUM(CASE WHEN status = 'in_progress' THEN 1 ELSE 0 END), 0) as in_progress,
          COALESCE(SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END), 0) as completed,
          COALESCE(SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END), 0) as cancelled
        FROM orders`,
        [],
        (err, r) => (err ? reject(err) : resolve(r))
      );
    });
    const summary = {
      total: safeNum(row, "total"),
      pending: safeNum(row, "pending"),
      in_progress: safeNum(row, "in_progress"),
      completed: safeNum(row, "completed"),
      cancelled: safeNum(row, "cancelled"),
    };
    res.json({ success: true, summary });
  } catch (error) {
    console.error("Error fetching summary:", error);
    res.status(500).json({ success: false, error: "Failed to fetch summary", details: error.message });
  }
}

// Revenue analytics (fault-tolerant when orders table is empty)
export async function getRevenueAnalytics(req, res) {
  try {
    const db = getDatabase();
    const orders = await new Promise((resolve, reject) => {
      db.all(
        "SELECT service_type, status, date_created, COALESCE(finalPrice, price) as amount FROM orders",
        [],
        (err, rows) => (err ? reject(err) : resolve(rows || []))
      );
    });

    const now = new Date();
    const thisMonthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const thirtyDaysAgo = subDays(now, 30);

    let totalRevenue = 0;
    let monthlyRevenue = 0;
    const revenueByService = {};

    for (const o of orders) {
      const amount = safeNum(o, "amount");
      if (o.status !== "completed") continue;
      totalRevenue += amount;
      const d = o.date_created ? new Date(o.date_created) : null;
      if (d && d >= thirtyDaysAgo) monthlyRevenue += amount;
      const svc = o.service_type || "other";
      revenueByService[svc] = (revenueByService[svc] || 0) + amount;
    }

    const completedCount = orders.filter((o) => o.status === "completed").length;
    const averageOrderValue = completedCount > 0 ? totalRevenue / completedCount : 0;

    const analytics = {
      totalRevenue,
      monthlyRevenue,
      averageOrderValue,
      revenueByService,
    };
    res.json({ success: true, analytics });
  } catch (error) {
    console.error("Error fetching revenue analytics:", error);
    res.json({
      success: true,
      analytics: {
        totalRevenue: 0,
        monthlyRevenue: 0,
        averageOrderValue: 0,
        revenueByService: {},
      },
    });
  }
}

// Trend analytics (fault-tolerant when orders table is empty)
export async function getTrendAnalytics(req, res) {
  try {
    const db = getDatabase();
    const row = await new Promise((resolve, reject) => {
      db.get(
        `SELECT 
          COUNT(*) as total,
          COALESCE(SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END), 0) as pending,
          COALESCE(SUM(CASE WHEN status = 'in_progress' THEN 1 ELSE 0 END) , 0) as in_progress,
          COALESCE(SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END), 0) as completed,
          COALESCE(SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END), 0) as cancelled
        FROM orders`,
        [],
        (err, r) => (err ? reject(err) : resolve(r))
      );
    });

    const total = safeNum(row, "total");
    const pending = safeNum(row, "pending");
    const inProgress = safeNum(row, "in_progress");
    const completed = safeNum(row, "completed");
    const cancelled = safeNum(row, "cancelled");

    const trends = {
      totalOrders: { value: 0, isPositive: true },
      monthlyRevenue: { value: 0, isPositive: true },
      yearlyRevenue: { value: 0, isPositive: true },
      completedOrders: { value: 0, isPositive: true },
      projectsInProgress: { value: 0, isPositive: true },
      newQuotes: { value: 0, isPositive: true },
      cancelled: { value: 0, isPositive: false },
      averageOrderValue: { value: 0, isPositive: true },
    };
    res.json({ success: true, trends });
  } catch (error) {
    console.error("Error fetching trend analytics:", error);
    res.json({
      success: true,
      trends: {
        totalOrders: { value: 0, isPositive: true },
        monthlyRevenue: { value: 0, isPositive: true },
        yearlyRevenue: { value: 0, isPositive: true },
        completedOrders: { value: 0, isPositive: true },
        projectsInProgress: { value: 0, isPositive: true },
        newQuotes: { value: 0, isPositive: true },
        cancelled: { value: 0, isPositive: false },
        averageOrderValue: { value: 0, isPositive: true },
      },
    });
  }
}

export async function getOrdersByEmail(req, res) {
  try {
    const { email } = req.params;
    const db = getDatabase();
    const orders = await new Promise((resolve, reject) => {
      db.all("SELECT * FROM orders WHERE customer_email = ? ORDER BY date_created DESC", [email], (err, rows) => {
        if (err) reject(err);
        else resolve(rows || []);
      });
    });
    const parsedOrders = orders.map(order => ({
      ...order,
      details: order.details ? JSON.parse(order.details) : null,
      service_fields: order.service_fields ? JSON.parse(order.service_fields) : null,
      file_paths: order.file_paths ? JSON.parse(order.file_paths) : [],
    }));
    res.json({ success: true, orders: parsedOrders });
  } catch (error) {
    console.error("Error fetching orders by email:", error);
    res.status(500).json({ error: "Failed to fetch orders", details: error.message });
  }
}

// Delete order
export async function deleteOrder(req, res) {
  try {
    const { id } = req.params;
    const db = getDatabase();

    // Delete dependent records first to avoid FK constraints
    await new Promise((resolve, reject) => {
      db.run("DELETE FROM order_updates WHERE order_id = ?", [id], (err) => {
        if (err) reject(err);
        else resolve();
      });
    });

    await new Promise((resolve, reject) => {
      db.run("DELETE FROM order_tags WHERE order_id = ?", [id], (err) => {
        if (err) reject(err);
        else resolve();
      });
    });

    await new Promise((resolve, reject) => {
      db.run("DELETE FROM notifications WHERE order_id = ?", [id], (err) => {
        if (err) reject(err);
        else resolve();
      });
    });

    const result = await new Promise((resolve, reject) => {
      db.run("DELETE FROM orders WHERE order_id = ?", [id], function (err) {
        if (err) reject(err);
        else resolve(this.changes);
      });
    });

    if (result === 0) {
      return res.status(404).json({ error: "Order not found" });
    }

    if (req.user) {
      await logActivity(req.user.id, "order_deleted", id, { order_id: id });
    }

    res.json({ success: true, message: "Order deleted successfully" });
  } catch (error) {
    console.error("Error deleting order:", error);
    res.status(500).json({ error: "Failed to delete order", details: error.message });
  }
}

// Duplicate order
export async function duplicateOrder(req, res) {
  try {
    const { id } = req.params;
    const db = getDatabase();

    const order = await new Promise((resolve, reject) => {
      db.get("SELECT * FROM orders WHERE order_id = ?", [id], (err, row) => {
        if (err) reject(err);
        else resolve(row);
      });
    });

    if (!order) {
      return res.status(404).json({ error: "Order not found" });
    }

    const newOrderId = `ORD-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const now = new Date().toISOString();

    const query = `
      INSERT INTO orders (
        order_id, customer_name, customer_email, customer_phone, 
        service_type, status, details, service_fields, file_paths, 
        notes, admin_notes, price, finalPrice, date_created, date_updated, coupon_code
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    const params = [
      newOrderId, order.customer_name, order.customer_email, order.customer_phone,
      order.service_type, 'pending', order.details, order.service_fields, order.file_paths,
      order.notes, order.admin_notes, order.price, order.finalPrice, now, now,
      order.coupon_code || null
    ];

    await new Promise((resolve, reject) => {
      db.run(query, params, function (err) {
        if (err) reject(err);
        else resolve();
      });
    });

    if (req.user) {
      await logActivity(req.user.id, "order_duplicated", newOrderId, { original_order_id: id });
    }

    res.json({ success: true, message: "Order duplicated successfully", order_id: newOrderId });
  } catch (error) {
    console.error("Error duplicating order:", error);
    res.status(500).json({ error: "Failed to duplicate order", details: error.message });
  }
}
