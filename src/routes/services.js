import express from "express";
import {
  getAllServices,
  getServiceByKey,
  updateServiceStatus,
  bulkUpdateServiceStatuses,
} from "../controllers/serviceController.js";
import { verifyToken } from "../middlewares/auth.js";

const router = express.Router();

// Public routes - for user-side access (must come before parameterized routes)
router.get("/public", getAllServices); // Public endpoint for user-side dropdown

// Protected routes - require authentication
router.get("/", verifyToken, getAllServices);
router.put("/:id/status", verifyToken, updateServiceStatus);
router.put("/bulk/status", verifyToken, bulkUpdateServiceStatuses);

// Public route - get service by key (must come after other routes to avoid conflicts)
router.get("/:key", getServiceByKey);

export default router;

