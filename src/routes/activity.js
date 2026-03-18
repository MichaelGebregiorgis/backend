import express from "express";
import { getActivityLog } from "../controllers/activityController.js";
import { verifyToken } from "../middlewares/auth.js";

const router = express.Router();

// Protected route - require authentication
router.get("/", verifyToken, getActivityLog);

export default router;

