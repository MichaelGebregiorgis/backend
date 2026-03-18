import multer from "multer";
import path from "path";
import { fileURLToPath } from "url";
import { dirname } from "path";
import { getDatabase } from "../db/index.js";
import { generateOrderId } from "../utils/orderId.js";
import { notifyNewOrder, notifyFileUpload } from "../services/telegram.js";
import { logActivity } from "./activityController.js";
import { redeemCouponByCode } from "./couponController.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// For Vercel: use /tmp/uploads, for local: use backend/uploads
const isVercel = process.env.VERCEL === "1" || process.env.VERCEL_ENV;
const uploadsBaseDir = isVercel ? "/tmp/uploads" : path.join(__dirname, "../uploads");

// Ensure uploads directory exists
import fs from "fs";
if (!fs.existsSync(uploadsBaseDir)) {
  try {
    fs.mkdirSync(uploadsBaseDir, { recursive: true });
  } catch (err) {
    console.error("Failed to create uploads directory:", err);
  }
}

// Configure multer for file uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadsBaseDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
    const ext = path.extname(file.originalname);
    cb(null, file.fieldname + "-" + uniqueSuffix + ext);
  },
});

// File filter
const fileFilter = (req, file, cb) => {
  const allowedTypes = [
    ".step",
    ".stp",
    ".stl",
    ".obj",
    ".dwg",
    ".dxf",
    ".pdf",
    ".png",
    ".jpg",
    ".jpeg",
    ".gif",
    ".zip",
    ".rar",
  ];
  const ext = path.extname(file.originalname).toLowerCase();
  
  if (allowedTypes.includes(ext)) {
    cb(null, true);
  } else {
    cb(new Error(`File type ${ext} is not allowed`), false);
  }
};

export const upload = multer({
  storage: storage,
  limits: {
    fileSize: 100 * 1024 * 1024, // 100MB max file size
  },
  fileFilter: fileFilter,
});

// Handle file upload and order creation
export async function handleUpload(req, res) {
  try {
    if (!req.files || req.files.length === 0) {
      return res.status(400).json({ error: "No files uploaded" });
    }

    const {
      customer_name,
      customer_email,
      customer_phone,
      company_name,
      service_type,
      service_fields,
      timeline,
      notes,
      coupon_code,
    } = req.body;

    // Validate required fields
    if (!customer_name || !customer_email || !service_type) {
      return res.status(400).json({
        error: "Missing required fields: customer_name, customer_email, service_type",
      });
    }

    // Generate order ID
    const order_id = generateOrderId();

    // Store file names only (no directory prefix)
    const file_paths = req.files.map((file) => file.filename);

    // Parse service_fields if it's a string
    let parsedServiceFields = {};
    if (service_fields) {
      try {
        parsedServiceFields = typeof service_fields === "string" 
          ? JSON.parse(service_fields) 
          : service_fields;
      } catch (e) {
        parsedServiceFields = {};
      }
    }

    // Prepare order details
    const details = JSON.stringify({
      customer_phone: customer_phone || null,
      company_name: company_name || null,
      timeline: timeline || null,
      notes: notes || null,
    });

    // Save to database
    const db = getDatabase();
    const couponToStore = (coupon_code && String(coupon_code).trim()) ? String(coupon_code).trim().toUpperCase() : null;
    const sql = `INSERT INTO orders (
      order_id, customer_name, customer_email, customer_phone, company_name,
      service_type, details, service_fields, file_paths, timeline, notes, status, coupon_code
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

    await new Promise((resolve, reject) => {
      db.run(
        sql,
        [
          order_id,
          customer_name,
          customer_email,
          customer_phone || null,
          company_name || null,
          service_type,
          details,
          JSON.stringify(parsedServiceFields),
          JSON.stringify(file_paths),
          timeline || null,
          notes || null,
          "pending",
          couponToStore,
        ],
        function (err) {
          if (err) {
            reject(err);
          } else {
            resolve(this.lastID);
          }
        }
      );
    });

    // Create initial order update
    const updateSql = `INSERT INTO order_updates (order_id, status, message) VALUES (?, ?, ?)`;
    await new Promise((resolve, reject) => {
      db.run(
        updateSql,
        [order_id, "pending", "Order created and received"],
        (err) => {
          if (err) reject(err);
          else resolve();
        }
      );
    });

    // Send Telegram notification for new order (non-blocking)
    notifyNewOrder({
      order_id,
      customer_name,
      customer_email,
      customer_phone,
      company_name,
      service_type,
      service_fields: parsedServiceFields,
      file_count: req.files.length,
      timeline,
      notes,
    }).catch((err) => {
      console.error("[UPLOAD] Telegram notification failed:", err);
    });

    // Send each uploaded file to Telegram (non-blocking)
    for (const file of req.files) {
      notifyFileUpload(file.filename, order_id, file.originalname).catch((err) => {
        console.error(`[UPLOAD] Telegram file notification failed for ${file.filename}:`, err);
      });
    }

    // Log activity (no admin_id for customer orders)
    try {
      await logActivity(null, "order_created", order_id, {
        customer_name,
        service_type,
        files_count: req.files.length,
      });
    } catch (err) {
      console.error("Failed to log activity:", err);
    }

    if (coupon_code && String(coupon_code).trim()) {
      try {
        const redeemResult = await redeemCouponByCode(coupon_code);
        if (!redeemResult.valid) {
          // Order already created; coupon was invalid/expired/maxed — don't fail the request
          console.warn("[UPLOAD] Coupon not applied for order " + order_id + ":", redeemResult.message);
        }
      } catch (err) {
        console.error("[UPLOAD] Coupon redeem failed (order already created):", err);
      }
    }

    res.status(201).json({
      success: true,
      message: "Order created successfully",
      order_id,
      files_uploaded: req.files.length,
    });
  } catch (error) {
    console.error("Upload error:", error);
    res.status(500).json({ error: "Failed to process upload", details: error.message });
  }
}

// NOTE: createManualOrder removed - manual order creation is handled by the public upload endpoint

// List all uploaded files from orders
export async function listUploads(req, res) {
  try {
    const db = getDatabase();
    const orders = await new Promise((resolve, reject) => {
      db.all("SELECT order_id, service_type, date_created, file_paths, status FROM orders", [], (err, rows) => {
        if (err) reject(err);
        else resolve(rows);
      });
    });

    const files = [];
    for (const order of orders) {
      const filePaths = order.file_paths ? JSON.parse(order.file_paths) : [];
      filePaths.forEach((filename) => {
        files.push({
          filename,
          order_id: order.order_id,
          service_type: order.service_type,
          status: order.status,
          date_created: order.date_created,
        });
      });
    }

    res.json({ success: true, files, count: files.length });
  } catch (error) {
    console.error("Error listing uploads:", error);
    res.status(500).json({ error: "Failed to list uploads", details: error.message });
  }
}

