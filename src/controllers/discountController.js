import { serviceDiscounts, settings } from "../db/index.js";
import { createNotification } from "./notificationController.js";

const DISCOUNT_SYSTEM_KEY = "discount_system_enabled";

/**
 * Get discount system enabled flag (public).
 */
export async function getDiscountConfig(req, res) {
  try {
    const raw = await settings.get(DISCOUNT_SYSTEM_KEY);
    const discountSystemEnabled = raw === "true" || raw === true;
    res.json({ success: true, discountSystemEnabled });
  } catch (error) {
    console.error("Error fetching discount config:", error);
    res.status(500).json({ error: "Failed to fetch config", details: error.message });
  }
}

/**
 * Get all service discounts (admin).
 */
export async function getAllDiscounts(req, res) {
  try {
    const list = await serviceDiscounts.findAll();
    res.json({ success: true, discounts: list });
  } catch (error) {
    console.error("Error fetching discounts:", error);
    res.status(500).json({ error: "Failed to fetch discounts", details: error.message });
  }
}

/**
 * Get active discounts keyed by service_key (public, for quotes page).
 * Only returns discounts when the discount system is enabled globally.
 */
export async function getActiveDiscountsByService(req, res) {
  try {
    const raw = await settings.get(DISCOUNT_SYSTEM_KEY);
    if (raw !== "true" && raw !== true) {
      return res.json({ success: true, discounts: {} });
    }
    const list = await serviceDiscounts.findAll();
    const byService = {};
    (list || []).forEach((d) => {
      if (d.enabled === 1 || d.enabled === true) {
        byService[d.service_key] = {
          discount_type: d.discount_type,
          discount_value: parseFloat(d.discount_value),
          enabled: true,
        };
      }
    });
    res.json({ success: true, discounts: byService });
  } catch (error) {
    console.error("Error fetching active discounts:", error);
    res.status(500).json({ error: "Failed to fetch discounts", details: error.message });
  }
}

/**
 * Create or update a service discount (admin).
 * Body: { service_key, discount_type: 'percentage'|'fixed', discount_value }
 * No per-service enabled toggle; use the global "Enable discount system" instead.
 */
export async function upsertDiscount(req, res) {
  try {
    const { service_key, discount_type, discount_value } = req.body;

    if (!service_key || !discount_type || discount_value == null) {
      return res.status(400).json({
        error: "service_key, discount_type, and discount_value are required",
      });
    }
    if (!["percentage", "fixed"].includes(discount_type)) {
      return res.status(400).json({ error: "discount_type must be 'percentage' or 'fixed'" });
    }
    const num = parseFloat(discount_value);
    if (isNaN(num) || num < 0) {
      return res.status(400).json({ error: "discount_value must be a non-negative number" });
    }
    if (discount_type === "percentage" && num > 100) {
      return res.status(400).json({ error: "percentage discount cannot exceed 100" });
    }

    await serviceDiscounts.upsert({
      service_key: String(service_key).trim(),
      discount_type,
      discount_value: num,
      enabled: true,
    });

    try {
      await createNotification(
        "discount_created",
        null,
        `Discount for service "${service_key}": ${discount_type === "percentage" ? num + "%" : "ETB " + num}`
      );
    } catch (notifErr) {
      console.error("Failed to create discount notification:", notifErr);
    }

    res.json({ success: true, message: "Discount saved" });
  } catch (error) {
    console.error("Error upserting discount:", error);
    res.status(500).json({ error: "Failed to save discount", details: error.message });
  }
}

/**
 * Delete a service discount by service_key (admin).
 */
export async function deleteDiscount(req, res) {
  try {
    const { serviceKey } = req.params;
    if (!serviceKey) {
      return res.status(400).json({ error: "serviceKey is required" });
    }
    await serviceDiscounts.deleteByServiceKey(serviceKey);
    res.json({ success: true, message: "Discount removed" });
  } catch (error) {
    console.error("Error deleting discount:", error);
    res.status(500).json({ error: "Failed to delete discount", details: error.message });
  }
}
