import { Router } from "express";
import { verifyToken } from "../auth/auth.middleware.js";
import { Notification } from "./notification.model.js";

const router = Router();

// My latest notifications and how many are unread
router.get("/", verifyToken, async (req, res) => {
  const [items, unread] = await Promise.all([
    Notification.find({ user: req.user.id }).sort({ createdAt: -1 }).limit(30),
    Notification.countDocuments({ user: req.user.id, read: false }),
  ]);
  res.json({ success: true, data: items, unread });
});

router.patch("/read-all", verifyToken, async (req, res) => {
  await Notification.updateMany({ user: req.user.id, read: false }, { read: true });
  res.json({ success: true });
});

export default router;
