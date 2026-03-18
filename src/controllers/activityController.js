import { getDatabase } from "../db/index.js";
import { createNotification } from "./notificationController.js";

// Log activity and create notification if applicable
export async function logActivity(adminId, action, orderId = null, details = null) {
  const db = getDatabase();
  
  return new Promise((resolve, reject) => {
    db.run(
      "INSERT INTO activity_log (admin_id, action, order_id, details) VALUES (?, ?, ?, ?)",
      [adminId, action, orderId, details ? JSON.stringify(details) : null],
      async function (err) {
        if (err) {
          console.error("Error logging activity:", err);
          reject(err);
        } else {
          // Create notification for specific events
          // Map activity actions to notification types
          const notificationTypeMap = {
            'order_created': 'new_order',
            'price_updated': 'price_update',
            'status_update': 'status_update'
          };
          
          if (notificationTypeMap[action]) {
            try {
              let message = '';
              const detailsObj = typeof details === 'string' ? JSON.parse(details) : details;
              const notificationType = notificationTypeMap[action];
              
              switch (action) {
                case 'order_created':
                  message = `New order received${detailsObj?.customer_name ? ` from ${detailsObj.customer_name}` : ''}`;
                  break;
                case 'price_updated':
                  const price = detailsObj?.finalPrice || detailsObj?.price;
                  message = price 
                    ? `Price updated to ETB ${parseFloat(price).toLocaleString()}${orderId ? ` for order #${orderId}` : ''}`
                    : `Price updated${orderId ? ` for order #${orderId}` : ''}`;
                  break;
                case 'status_update':
                  const status = detailsObj?.status || detailsObj?.new_status || 'unknown';
                  message = `Order status changed to ${status}${orderId ? ` for order #${orderId}` : ''}`;
                  break;
                default:
                  message = `New ${action.replace(/_/g, ' ')}${orderId ? ` for order #${orderId}` : ''}`;
              }
              
              await createNotification(notificationType, orderId, message);
            } catch (notifErr) {
              // Don't fail activity logging if notification creation fails
              console.error("Failed to create notification (non-critical):", notifErr);
            }
          }
          resolve(this.lastID);
        }
      }
    );
  });
}

// Get activity log
export async function getActivityLog(req, res) {
  try {
    const { limit = 50, offset = 0, order_id } = req.query;
    const db = getDatabase();

    let sql = "SELECT al.*, au.username as admin_username FROM activity_log al LEFT JOIN admin_users au ON al.admin_id = au.id WHERE 1=1";
    const params = [];

    if (order_id) {
      sql += " AND al.order_id = ?";
      params.push(order_id);
    }

    sql += " ORDER BY al.timestamp DESC LIMIT ? OFFSET ?";
    params.push(parseInt(limit), parseInt(offset));

    const activities = await new Promise((resolve, reject) => {
      db.all(sql, params, (err, rows) => {
        if (err) reject(err);
        else resolve(rows);
      });
    });

    // Parse details JSON safely
    const parsedActivities = activities.map((activity) => {
      let details = null;
      if (activity.details) {
        try {
          details = typeof activity.details === 'string' ? JSON.parse(activity.details) : activity.details;
        } catch (e) {
          console.error("Error parsing activity details:", e);
          details = null;
        }
      }
      return {
        ...activity,
        details,
      };
    });

    res.json({ success: true, activities: parsedActivities, count: parsedActivities.length });
  } catch (error) {
    console.error("Error fetching activity log:", error);
    res.status(500).json({ error: "Failed to fetch activity log", details: error.message });
  }
}


