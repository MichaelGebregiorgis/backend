import { notifications as notificationsDb } from "../db/index.js";

// Create a notification
export async function createNotification(type, orderId, message, description = null, referenceId = null) {
  try {
    return await notificationsDb.create({
      type,
      order_id: orderId,
      message,
      description,
      reference_id: referenceId
    });
  } catch (err) {
    console.error("Error creating notification:", err);
    throw err;
  }
}

// Get all notifications (with optional filters)
export async function getNotifications(req, res) {
  try {
    const { limit = 20, unread_only = "true" } = req.query;

    const isUnreadOnly = unread_only === "true" || unread_only === true || unread_only === undefined;

    const notifications = await notificationsDb.findAll({
      limit: parseInt(limit),
      unread_only: isUnreadOnly
    });

    // Get unread count
    const unreadCount = await notificationsDb.getUnreadCount();

    res.json({
      success: true,
      notifications: notifications.map(n => ({
        id: n.id,
        type: n.type,
        order_id: n.order_id || n.orderId,
        message: n.message,
        is_read: n.is_read === 1 || n.is_read === true,
        created_at: n.created_at || n.createdAt,
      })),
      unreadCount,
    });
  } catch (error) {
    console.error("Error fetching notifications:", error);
    res.status(500).json({ error: "Failed to fetch notifications", details: error.message });
  }
}

// Mark notification as read
export async function markNotificationAsRead(req, res) {
  try {
    const { id } = req.params;

    await notificationsDb.markAsRead(id);

    const unreadCount = await notificationsDb.getUnreadCount();

    res.json({ success: true, message: "Notification marked as read", unreadCount });
  } catch (error) {
    console.error("Error marking notification as read:", error);
    res.status(500).json({ error: "Failed to mark notification as read", details: error.message });
  }
}

// Mark all notifications as read
export async function markAllNotificationsAsRead(req, res) {
  try {
    const changes = await notificationsDb.markAllAsRead();

    const unreadCount = await notificationsDb.getUnreadCount();

    res.json({
      success: true,
      message: "All notifications marked as read",
      updatedCount: changes,
      unreadCount
    });
  } catch (error) {
    console.error("Error marking all notifications as read:", error);
    res.status(500).json({ error: "Failed to mark all notifications as read", details: error.message });
  }
}

