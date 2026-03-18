import { settings, coupons } from "../db/index.js";
import { createNotification } from "./notificationController.js";

const COUPON_SYSTEM_KEY = "coupon_system_enabled";

/**
 * Get coupon system enabled flag (public).
 */
export async function getCouponConfig(req, res) {
  try {
    const raw = await settings.get(COUPON_SYSTEM_KEY);
    const couponSystemEnabled = raw === "true" || raw === true;
    res.json({ success: true, couponSystemEnabled });
  } catch (error) {
    console.error("Error fetching coupon config:", error);
    res.status(500).json({ error: "Failed to fetch config", details: error.message });
  }
}

/**
 * List all coupons (admin).
 */
export async function listCoupons(req, res) {
  try {
    const list = await coupons.findAll();
    res.json({ success: true, coupons: list });
  } catch (error) {
    console.error("Error listing coupons:", error);
    res.status(500).json({ error: "Failed to list coupons", details: error.message });
  }
}

/**
 * Create coupon (admin).
 */
export async function createCoupon(req, res) {
  try {
    const { code, discount_type, discount_value, max_uses } = req.body;

    if (!code || !discount_type || discount_value == null || max_uses == null) {
      return res.status(400).json({
        error: "code, discount_type, discount_value, and max_uses are required",
      });
    }
    if (!["percentage", "fixed"].includes(discount_type)) {
      return res.status(400).json({ error: "discount_type must be 'percentage' or 'fixed'" });
    }
    const numVal = parseFloat(discount_value);
    if (isNaN(numVal) || numVal < 0) {
      return res.status(400).json({ error: "discount_value must be a non-negative number" });
    }
    if (discount_type === "percentage" && numVal > 100) {
      return res.status(400).json({ error: "percentage cannot exceed 100" });
    }
    const max = parseInt(max_uses, 10);
    if (isNaN(max) || max < 1) {
      return res.status(400).json({ error: "max_uses must be at least 1" });
    }

    const id = await coupons.create({ code, discount_type, discount_value: numVal, max_uses: max });

    try {
      await createNotification(
        "coupon_created",
        null,
        `Coupon "${(code || "").trim().toUpperCase()}" created (${discount_type === "percentage" ? numVal + "%" : "ETB " + numVal})`
      );
    } catch (notifErr) {
      console.error("Failed to create coupon notification:", notifErr);
    }

    res.status(201).json({ success: true, id, message: "Coupon created" });
  } catch (error) {
    console.error("Error creating coupon:", error);
    res.status(500).json({ error: "Failed to create coupon", details: error.message });
  }
}

/**
 * Delete coupon (admin).
 */
export async function deleteCoupon(req, res) {
  try {
    const { id } = req.params;
    await coupons.delete(id);
    res.json({ success: true, message: "Coupon deleted" });
  } catch (error) {
    console.error("Error deleting coupon:", error);
    res.status(500).json({ error: "Failed to delete coupon", details: error.message });
  }
}

/**
 * Validate coupon (public). Returns valid + discount info or invalid reason.
 */
export async function validateCoupon(req, res) {
  try {
    const code = (req.query.code || req.body.code || "").trim();
    if (!code) {
      return res.json({
        success: true,
        valid: false,
        message: "Invalid coupon",
      });
    }

    const coupon = await coupons.findByCode(code);
    if (!coupon) {
      return res.json({
        success: true,
        valid: false,
        message: "Invalid coupon",
      });
    }

    if (coupon.status === "expired") {
      return res.json({
        success: true,
        valid: false,
        message: "Coupon expired",
      });
    }

    if (coupon.status === "fully_used" || (coupon.used_count >= coupon.max_uses)) {
      return res.json({
        success: true,
        valid: false,
        message: "Coupon max usage reached",
      });
    }

    res.json({
      success: true,
      valid: true,
      message: "Coupon applied successfully!",
      discount_type: coupon.discount_type,
      discount_value: parseFloat(coupon.discount_value),
    });
  } catch (error) {
    console.error("Error validating coupon:", error);
    res.status(500).json({ error: "Failed to validate coupon", details: error.message });
  }
}

/**
 * Redeem coupon by code (helper for use from upload/order flow). Returns { success, valid, message } or throws.
 */
export async function redeemCouponByCode(code) {
  const c = (code || "").trim();
  if (!c) return { success: false, valid: false, message: "code is required" };

  const coupon = await coupons.findByCode(c);
  if (!coupon) return { success: true, valid: false, message: "Invalid coupon" };
  if (coupon.status !== "active") return { success: true, valid: false, message: "Coupon is not active" };
  const used = parseInt(coupon.used_count, 10) || 0;
  const max = parseInt(coupon.max_uses, 10) || 0;
  if (used >= max) return { success: true, valid: false, message: "Coupon max usage reached" };

  await coupons.incrementUsed(coupon.id);
  const newUsed = used + 1;

  if (newUsed >= max) {
    await coupons.setStatus(coupon.id, "fully_used");
    try {
      await createNotification(
        "coupon_max_used",
        null,
        `Coupon "${coupon.code}" has reached maximum uses (${max})`
      );
    } catch (notifErr) {
      console.error("Failed to create coupon max-used notification:", notifErr);
    }
  }

  return { success: true, valid: true, used_count: newUsed, max_uses: max };
}

/**
 * Redeem coupon (increment use). Called when order is submitted with a valid coupon.
 */
export async function redeemCoupon(req, res) {
  try {
    const code = (req.body.code || "").trim();
    if (!code) {
      return res.status(400).json({ error: "code is required" });
    }

    const result = await redeemCouponByCode(code);
    if (!result.valid) {
      return res.status(400).json({ success: true, valid: false, message: result.message });
    }

    res.json({
      success: true,
      valid: true,
      used_count: result.used_count,
      max_uses: result.max_uses,
    });
  } catch (error) {
    console.error("Error redeeming coupon:", error);
    res.status(500).json({ error: "Failed to redeem coupon", details: error.message });
  }
}
