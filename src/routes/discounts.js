import express from "express";
import {
  getDiscountConfig,
  getAllDiscounts,
  getActiveDiscountsByService,
  upsertDiscount,
  deleteDiscount,
} from "../controllers/discountController.js";
import { verifyToken, requireAdmin } from "../middlewares/auth.js";

const router = express.Router();

router.get("/config", getDiscountConfig);
router.get("/by-service", getActiveDiscountsByService);
router.get("/", verifyToken, requireAdmin, getAllDiscounts);
router.post("/", verifyToken, requireAdmin, upsertDiscount);
router.delete("/service/:serviceKey", verifyToken, requireAdmin, deleteDiscount);

export default router;
