import express from "express";
import {
  getSettings,
  getSetting,
  updateSettings,
  updateSetting,
} from "../controllers/settingsController.js";
import { verifyToken, requireAdmin } from "../middlewares/auth.js";

const router = express.Router();

// Protected admin routes
router.get("/", verifyToken, requireAdmin, getSettings);
router.get("/:key", verifyToken, requireAdmin, getSetting);
router.put("/", verifyToken, requireAdmin, updateSettings);
router.put("/:key", verifyToken, requireAdmin, updateSetting);

export default router;
