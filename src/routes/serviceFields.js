import express from "express";
import { getServiceFields, getAllServiceTypes } from "../config/serviceFields.js";

const router = express.Router();

// Get fields for a specific service
router.get("/:serviceType", (req, res) => {
  const { serviceType } = req.params;
  let fields = getServiceFields(serviceType);
  
  // Handle redirects for old service keys
  if (fields && fields.redirectTo) {
    fields = getServiceFields(fields.redirectTo);
  }
  
  if (!fields) {
    return res.status(404).json({ error: "Service type not found" });
  }
  
  res.json({ success: true, service: fields });
});

// Get all service types
router.get("/", (req, res) => {
  const serviceTypes = getAllServiceTypes();
  res.json({ success: true, serviceTypes });
});

export default router;

