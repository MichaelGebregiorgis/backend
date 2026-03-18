import express from "express";
import {
    getMessages,
    getMessageById,
    updateMessageStatus,
    deleteMessage
} from "../controllers/contactController.js";
import { verifyToken } from "../middlewares/auth.js";

const router = express.Router();

// All routes are protected for admin
router.use(verifyToken);

router.get("/", getMessages);
router.get("/:id", getMessageById);
router.patch("/:id/read", (req, res) => {
    req.body.status = "read";
    updateMessageStatus(req, res);
});
router.delete("/:id", deleteMessage);

export default router;
