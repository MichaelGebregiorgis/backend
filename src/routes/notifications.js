import express from "express";
import {
  getNotifications,
  markNotificationAsRead,
  markAllNotificationsAsRead,
} from "../controllers/notificationController.js";
import { verifyToken } from "../middlewares/auth.js";

const router = express.Router();

// All routes require authentication
router.get("/", verifyToken, getNotifications);
router.patch("/:id/read", verifyToken, markNotificationAsRead);
router.patch("/read-all", verifyToken, markAllNotificationsAsRead);

export default router;

