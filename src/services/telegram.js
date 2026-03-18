import TelegramBot from "node-telegram-bot-api";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { dirname } from "path";
import { getDatabase } from "../db/index.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Lazy getters for environment variables (read at runtime, not module load time)
function getBotToken() {
  return process.env.TELEGRAM_BOT_TOKEN || "";
}

function getChatId() {
  return process.env.TELEGRAM_CHAT_ID || "";
}

let bot = null;
let isInitialized = false;
let initPromise = null;

/**
 * Mask sensitive token in logs (show first 4 and last 4 characters)
 */
function maskToken(token) {
  if (!token || token.length < 12) return "***";
  return `${token.substring(0, 4)}...${token.substring(token.length - 4)}`;
}

/**
 * Validate Telegram configuration
 * Returns { valid: boolean, errors: string[] }
 */
export function validateTelegramConfig() {
  const BOT_TOKEN = getBotToken();
  const CHAT_ID = getChatId();
  const errors = [];

  if (!BOT_TOKEN || BOT_TOKEN.trim() === "") {
    errors.push("TELEGRAM_BOT_TOKEN is missing or empty");
  } else if (!BOT_TOKEN.includes(":")) {
    errors.push("TELEGRAM_BOT_TOKEN appears to be invalid (should contain ':')");
  }

  if (!CHAT_ID || CHAT_ID.trim() === "") {
    errors.push("TELEGRAM_CHAT_ID is missing or empty");
  } else if (isNaN(parseInt(CHAT_ID))) {
    errors.push("TELEGRAM_CHAT_ID appears to be invalid (should be numeric)");
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Initialize Telegram bot
 * Lazy initialization for serverless compatibility
 * Safe to call multiple times (idempotent)
 */
export function initTelegramBot() {
  // If already initialized, return success
  if (isInitialized && bot !== null) {
    return true;
  }
  
  // If initialization is in progress, wait for it
  if (initPromise) {
    return initPromise.then(() => isInitialized);
  }
  
  // Start new initialization
  initPromise = (async () => {
    const BOT_TOKEN = getBotToken();
    const CHAT_ID = getChatId();
    const validation = validateTelegramConfig();

    if (!validation.valid) {
      console.warn("[TELEGRAM] ⚠️  Bot configuration invalid:");
      validation.errors.forEach((error) => {
        console.warn(`[TELEGRAM]   - ${error}`);
      });
      console.warn("[TELEGRAM] Telegram notifications will be disabled until configuration is fixed.");
      isInitialized = false;
      return false;
    }

    try {
      bot = new TelegramBot(BOT_TOKEN, { polling: false });
      isInitialized = true;
      console.log(`[TELEGRAM] ✅ Bot initialized successfully (Token: ${maskToken(BOT_TOKEN)}, Chat ID: ${CHAT_ID})`);
      return true;
    } catch (error) {
      console.error("[TELEGRAM] ❌ Failed to initialize bot:", error.message);
      isInitialized = false;
      bot = null;
      return false;
    }
  })();
  
  return initPromise;
}

/**
 * Check if Telegram notifications are enabled in settings
 */
async function isNotificationsEnabled() {
  try {
    const db = getDatabase();

    const setting = await new Promise((resolve, reject) => {
      db.get(
        "SELECT value FROM settings WHERE key = ?",
        ["telegram_notifications_enabled"],
        (err, row) => {
          if (err) reject(err);
          else resolve(row);
        }
      );
    });

    // Default to true if setting doesn't exist
    if (!setting) {
      return true;
    }

    return setting.value === "true";
  } catch (error) {
    console.error("[TELEGRAM] Error checking notification setting:", error.message);
    // Default to true on error to avoid blocking notifications
    return true;
  }
}

/**
 * Check if Telegram is available
 * Ensures bot is initialized before checking
 */
async function isAvailable() {
  const BOT_TOKEN = getBotToken();
  const CHAT_ID = getChatId();
  
  // Lazy initialize if not already done
  if (!isInitialized) {
    await initTelegramBot();
  }
  
  return isInitialized && bot !== null && BOT_TOKEN && CHAT_ID;
}

/**
 * Send a text message to Telegram
 * @param {string} text - Markdown formatted message text
 * @param {object} options - Optional parameters { eventType, orderId, parseMode }
 * @returns {Promise<boolean>} Success status
 */
export async function sendMessage(text, options = {}) {
  const { eventType = "unknown", orderId = null, parseMode = "Markdown" } = options;
  const CHAT_ID = getChatId();

  if (!(await isAvailable())) {
    console.log(`[TELEGRAM] ⏭️  Message skipped (${eventType}${orderId ? `, order: ${orderId}` : ""}) - bot not configured`);
    return false;
  }

  // Check if notifications are enabled in settings
  const notificationsEnabled = await isNotificationsEnabled();
  if (!notificationsEnabled) {
    console.log(`[TELEGRAM] ⏭️  Message skipped (${eventType}${orderId ? `, order: ${orderId}` : ""}) - notifications disabled in settings`);
    return false;
  }

  try {
    await bot.sendMessage(CHAT_ID, text, {
      parse_mode: parseMode,
    });
    console.log(`[TELEGRAM] ✅ Message sent (${eventType}${orderId ? `, order: ${orderId}` : ""})`);
    return true;
  } catch (error) {
    console.error(`[TELEGRAM] ❌ Failed to send message (${eventType}${orderId ? `, order: ${orderId}` : ""}):`, error.message);
    // Log full error details for debugging
    if (error.response) {
      console.error(`[TELEGRAM]   API Response:`, error.response);
    }
    return false;
  }
}

/**
 * Send a file to Telegram
 * @param {string} filePath - Relative path to file (from backend/uploads/)
 * @param {string} caption - Optional caption for the file
 * @param {string} orderId - Optional order ID for logging
 * @returns {Promise<boolean>} Success status
 */
export async function sendFile(filePath, caption = "", orderId = null) {
  const CHAT_ID = getChatId();

  if (!(await isAvailable())) {
    console.log(`[TELEGRAM] ⏭️  File skipped (${filePath}${orderId ? `, order: ${orderId}` : ""}) - bot not configured`);
    return false;
  }

  // Check if notifications are enabled in settings
  const notificationsEnabled = await isNotificationsEnabled();
  if (!notificationsEnabled) {
    console.log(`[TELEGRAM] ⏭️  File skipped (${filePath}${orderId ? `, order: ${orderId}` : ""}) - notifications disabled in settings`);
    return false;
  }

  // Construct full path to uploads directory
  // For Vercel: use /tmp/uploads, for local: use backend/uploads
  const isVercel = process.env.VERCEL === "1" || process.env.VERCEL_ENV;
  const uploadsBaseDir = isVercel ? "/tmp/uploads" : path.join(__dirname, "../uploads");
  const fullPath = path.join(uploadsBaseDir, filePath);

  if (!fs.existsSync(fullPath)) {
    console.error(`[TELEGRAM] ❌ File not found: ${path.basename(fullPath)}${orderId ? ` (order: ${orderId})` : ""}`);
    await sendMessage(
      `⚠️ *File Not Found*\n\nFile: \`${path.basename(filePath)}\`${orderId ? `\nOrder: \`${orderId}\`` : ""}`,
      { eventType: "file_not_found", orderId }
    );
    return false;
  }

  try {
    const fileStats = fs.statSync(fullPath);
    const maxFileSize = 50 * 1024 * 1024; // 50MB Telegram limit

    if (fileStats.size > maxFileSize) {
      // File too large, send message instead
      const sizeMB = (fileStats.size / 1024 / 1024).toFixed(2);
      await sendMessage(
        `📎 *File Too Large*\n\nFile: \`${path.basename(filePath)}\`\nSize: ${sizeMB} MB\nPath: \`${filePath}\`${orderId ? `\nOrder: \`${orderId}\`` : ""}`,
        { eventType: "file_too_large", orderId }
      );
      return false;
    }

    // Send file
    const fileStream = fs.createReadStream(fullPath);
    await bot.sendDocument(CHAT_ID, fileStream, {
      caption: caption || `📎 ${path.basename(filePath)}`,
      parse_mode: "Markdown",
    });

    console.log(`[TELEGRAM] ✅ File sent: ${path.basename(filePath)}${orderId ? ` (order: ${orderId})` : ""}`);
    return true;
  } catch (error) {
    console.error(`[TELEGRAM] ❌ Failed to send file (${path.basename(filePath)}${orderId ? `, order: ${orderId}` : ""}):`, error.message);
    if (error.response) {
      console.error(`[TELEGRAM]   API Response:`, error.response);
    }
    return false;
  }
}

/**
 * Format order details for Telegram message (Markdown)
 */
function formatOrderDetails(orderData) {
  const {
    order_id,
    customer_name,
    customer_email,
    customer_phone,
    company_name,
    service_type,
    service_fields,
    timeline,
    notes,
    file_count,
  } = orderData;

  let message = `📦 *New Order Received*\n\n`;
  message += `📋 *Order ID:* \`${order_id}\`\n`;
  message += `👤 *Customer:* ${customer_name}\n`;
  message += `📧 *Email:* ${customer_email}\n`;

  if (customer_phone) {
    message += `📱 *Phone:* ${customer_phone}\n`;
  }

  if (company_name) {
    message += `🏢 *Company:* ${company_name}\n`;
  }

  message += `\n🔧 *Service Type:* ${service_type}\n`;

  if (file_count !== undefined) {
    message += `📎 *Files:* ${file_count} file${file_count !== 1 ? "s" : ""}\n`;
  }

  if (timeline) {
    message += `⏰ *Timeline:* ${timeline}\n`;
  }

  if (service_fields) {
    message += `\n📝 *Service Details:*\n`;
    try {
      const fields = typeof service_fields === "string" ? JSON.parse(service_fields) : service_fields;
      for (const [key, value] of Object.entries(fields)) {
        if (value) {
          const label = key.replace(/_/g, " ").replace(/\b\w/g, (l) => l.toUpperCase());
          message += `  • ${label}: ${value}\n`;
        }
      }
    } catch (e) {
      message += `  ${service_fields}\n`;
    }
  }

  if (notes) {
    message += `\n📄 *Additional Notes:*\n${notes}\n`;
  }

  const timestamp = new Date().toLocaleString();
  message += `\n🕐 *Time:* ${timestamp}`;

  return message;
}

/**
 * Send new order notification
 * @param {object} orderData - Order data object
 * @returns {Promise<boolean>} Success status
 */
export async function notifyNewOrder(orderData) {
  try {
    const message = formatOrderDetails(orderData);
    return await sendMessage(message, {
      eventType: "order_created",
      orderId: orderData.order_id,
    });
  } catch (error) {
    console.error(`[TELEGRAM] ❌ Error in notifyNewOrder:`, error.message);
    return false;
  }
}

/**
 * Send order notification (alias for notifyNewOrder for consistency)
 */
export async function sendOrderNotification(order) {
  return await notifyNewOrder(order);
}

/**
 * Send file upload notification
 * @param {string} filePath - File path
 * @param {string} orderId - Order ID
 * @param {string} originalFilename - Original filename
 * @returns {Promise<boolean>} Success status
 */
export async function notifyFileUpload(filePath, orderId, originalFilename = null) {
  try {
    const caption = `📎 *Order File*\n\nOrder: \`${orderId}\`\nFile: \`${originalFilename || path.basename(filePath)}\``;
    return await sendFile(filePath, caption, orderId);
  } catch (error) {
    console.error(`[TELEGRAM] ❌ Error in notifyFileUpload:`, error.message);
    return false;
  }
}

/**
 * Send price update notification
 * @param {string} orderId - Order ID
 * @param {number} newPrice - New price
 * @param {number|null} previousPrice - Previous price (optional)
 * @param {string} currency - Currency code (default: ETB)
 * @returns {Promise<boolean>} Success status
 */
export async function notifyPriceUpdate(orderId, newPrice, previousPrice = null, currency = "ETB") {
  try {
    let message = `💰 *Price Updated*\n\n`;
    message += `📋 *Order ID:* \`${orderId}\`\n`;

    if (previousPrice !== null && previousPrice !== undefined) {
      message += `📉 *Previous:* ${currency} ${parseFloat(previousPrice).toLocaleString()}\n`;
    }

    message += `📈 *New Price:* ${currency} ${parseFloat(newPrice).toLocaleString()}\n`;

    const timestamp = new Date().toLocaleString();
    message += `\n🕐 *Time:* ${timestamp}`;

    return await sendMessage(message, {
      eventType: "price_updated",
      orderId: orderId,
    });
  } catch (error) {
    console.error(`[TELEGRAM] ❌ Error in notifyPriceUpdate:`, error.message);
    return false;
  }
}

/**
 * Send price update notification (alternative method with order object)
 * @param {object} order - Order object with order_id, finalPrice/price, etc.
 * @returns {Promise<boolean>} Success status
 */
export async function sendPriceUpdate(order) {
  const orderId = order.order_id || order.id;
  const newPrice = order.finalPrice || order.price;
  const previousPrice = order.previous_price || null;

  if (!orderId || newPrice === undefined || newPrice === null) {
    console.error("[TELEGRAM] ❌ Invalid order data for price update");
    return false;
  }

  return await notifyPriceUpdate(orderId, newPrice, previousPrice, "ETB");
}

/**
 * Send status update notification
 * @param {string} orderId - Order ID
 * @param {string} newStatus - New status
 * @param {string|null} oldStatus - Old status (optional)
 * @param {string|null} message - Optional message
 * @returns {Promise<boolean>} Success status
 */
export async function notifyStatusUpdate(orderId, newStatus, oldStatus = null, message = null) {
  try {
    let telegramMessage = `🔄 *Status Updated*\n\n`;
    telegramMessage += `📋 *Order ID:* \`${orderId}\`\n`;

    if (oldStatus) {
      telegramMessage += `📥 *Previous:* ${oldStatus}\n`;
    }

    telegramMessage += `📤 *New Status:* ${newStatus}\n`;

    if (message) {
      telegramMessage += `\n💬 *Message:* ${message}\n`;
    }

    const timestamp = new Date().toLocaleString();
    telegramMessage += `\n🕐 *Time:* ${timestamp}`;

    return await sendMessage(telegramMessage, {
      eventType: "status_update",
      orderId: orderId,
    });
  } catch (error) {
    console.error(`[TELEGRAM] ❌ Error in notifyStatusUpdate:`, error.message);
    return false;
  }
}

/**
 * Send order status update (alternative method with order object)
 * @param {object} order - Order object with order_id, status, etc.
 * @param {string} oldStatus - Previous status
 * @param {string|null} message - Optional message
 * @returns {Promise<boolean>} Success status
 */
export async function sendOrderStatusUpdate(order, oldStatus = null, message = null) {
  const orderId = order.order_id || order.id;
  const newStatus = order.status;

  if (!orderId || !newStatus) {
    console.error("[TELEGRAM] ❌ Invalid order data for status update");
    return false;
  }

  return await notifyStatusUpdate(orderId, newStatus, oldStatus, message);
}
