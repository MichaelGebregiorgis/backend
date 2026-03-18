import express from "express";
import {
  getCouponConfig,
  listCoupons,
  createCoupon,
  deleteCoupon,
  validateCoupon,
  redeemCoupon,
} from "../controllers/couponController.js";
import { verifyToken, requireAdmin } from "../middlewares/auth.js";

const router = express.Router();

router.get("/config", getCouponConfig);
router.get("/validate", validateCoupon);
router.post("/validate", validateCoupon);
router.post("/redeem", redeemCoupon);

router.get("/", verifyToken, requireAdmin, listCoupons);
router.post("/", verifyToken, requireAdmin, createCoupon);
router.delete("/:id", verifyToken, requireAdmin, deleteCoupon);

export default router;
