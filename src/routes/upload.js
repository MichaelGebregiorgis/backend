import express from "express";
import { handleUpload, upload, listUploads } from "../controllers/uploadController.js";
import { verifyToken } from "../middlewares/auth.js";

const router = express.Router();

router.post("/", upload.array("files", 20), handleUpload);
router.get("/list", verifyToken, listUploads);

export default router;

