import express from "express";
import { login, register, verify, changePassword, logout } from "../controllers/authController.js";
import { verifyToken } from "../middlewares/auth.js";
import { validate, schemas } from "../middlewares/validate.js";

const router = express.Router();

router.post("/login", validate(schemas.auth.login), login);
router.post("/register", validate(schemas.auth.register), register);
router.post("/logout", verifyToken, logout); // Requires valid token to logout
router.get("/verify", verifyToken, verify);
router.put("/change-password", verifyToken, validate(schemas.auth.changePassword), changePassword);

export default router;

