import { Router } from "express";
import { verifyToken, requireRole } from "./auth.middleware.js";

const router = Router();

// Any logged-in user: returns who the server thinks you are
router.get("/me", verifyToken, (req, res) => {
  res.json({ success: true, user: req.user });
});

// Test routes to prove role protection works (removed later)
router.get("/admin/ping", verifyToken, requireRole("admin"), (req, res) => {
  res.json({ success: true, message: "Admin access confirmed", user: req.user });
});

router.get("/manager/ping", verifyToken, requireRole("manager", "admin"), (req, res) => {
  res.json({ success: true, message: "Manager access confirmed", user: req.user });
});

export default router;
