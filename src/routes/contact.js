import express from "express";
import { submitMessage, getMessages, updateMessageStatus } from "../controllers/contactController.js";
import { verifyToken } from "../middlewares/auth.js";

const router = express.Router();

// Public route to submit message
router.post("/", submitMessage);

// Protected admin routes
router.get("/", verifyToken, getMessages);
router.put("/:id/status", verifyToken, updateMessageStatus);

export default router;
