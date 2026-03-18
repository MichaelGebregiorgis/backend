import express from "express";
import {
  getAllOrders,
  getOrderById,
  updateOrderStatus,
  updateOrderPrice,
  addOrderNotes,
  getOrderSummary,
  getOrdersByEmail,
  deleteOrder,
  duplicateOrder,
  getRevenueAnalytics,
  getTrendAnalytics,
} from "../controllers/orderController.js";
import { getActivityLog as getRecentActivity } from "../controllers/activityController.js";
import { bulkUpdateStatus, bulkDeleteOrders } from "../controllers/bulkController.js";
import { verifyToken } from "../middlewares/auth.js";

const router = express.Router();

// Public routes
router.get("/summary", getOrderSummary);
router.get("/activity", getRecentActivity);
router.get("/customer/:email", getOrdersByEmail); // Customer can view their orders by email

// Protected routes - require authentication
router.get("/", verifyToken, getAllOrders);
router.get("/analytics/revenue", verifyToken, getRevenueAnalytics); // Revenue analytics endpoint
router.get("/analytics/trends", verifyToken, getTrendAnalytics); // Trend analytics endpoint
router.get("/:id", verifyToken, getOrderById);
router.put("/:id/status", verifyToken, updateOrderStatus);
router.put("/:id/price", verifyToken, updateOrderPrice);
router.post("/:id/notes", verifyToken, addOrderNotes);
router.delete("/:id", verifyToken, deleteOrder);
router.post("/:id/duplicate", verifyToken, duplicateOrder);
router.post("/bulk/status", verifyToken, bulkUpdateStatus);
router.post("/bulk/delete", verifyToken, bulkDeleteOrders);

export default router;

