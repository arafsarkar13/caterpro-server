import { Router } from "express";
import { verifyToken, requireRole } from "../auth/auth.middleware.js";
import { HttpError, escapeRegex, getPaging } from "../../utils/httpError.js";
import { usersCollection, userFilter, publicUserFields } from "../../utils/users.js";
import { getManagerInfoMap } from "../../utils/managers.js";
import { Package } from "../package/package.model.js";
import { Booking } from "../booking/booking.model.js";

const router = Router();
router.use(verifyToken, requireRole("admin")); // every route in this file is admin-only

const ROLES = ["customer", "manager", "admin"];

// ---------- Managers ----------
router.get("/managers", async (req, res) => {
  const filter = { role: "manager" };
  if (req.query.search) {
    const pattern = { $regex: escapeRegex(req.query.search), $options: "i" };
    filter.$or = [{ name: pattern }, { email: pattern }];
  }

  const managers = await usersCollection().find(filter).project(publicUserFields).sort({ createdAt: -1 }).toArray();
  const ids = managers.map((m) => String(m._id));

  const [packageCounts, bookingCounts, infoMap] = await Promise.all([
    Package.aggregate([{ $match: { manager: { $in: ids }, isDeleted: false } }, { $group: { _id: "$manager", count: { $sum: 1 } } }]),
    Booking.aggregate([{ $match: { manager: { $in: ids } } }, { $group: { _id: "$manager", count: { $sum: 1 } } }]),
    getManagerInfoMap(ids),
  ]);
  const packages = new Map(packageCounts.map((c) => [c._id, c.count]));
  const bookings = new Map(bookingCounts.map((c) => [c._id, c.count]));

  const data = managers.map((m) => ({
    ...m,
    id: String(m._id),
    businessName: infoMap.get(String(m._id))?.businessName || "",
    packageCount: packages.get(String(m._id)) || 0,
    bookingCount: bookings.get(String(m._id)) || 0,
  }));
  res.json({ success: true, data });
});

// Authorize a manager: the person registers first, then the admin approves them by email
router.post("/managers", async (req, res) => {
  const email = String(req.body.email || "").trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new HttpError(400, "Enter a valid email address");

  const user = await usersCollection().findOne({ email });
  if (!user) throw new HttpError(404, "No account with this email. Ask them to register first, then authorize them here");
  if (user.role === "admin") throw new HttpError(400, "This account is an admin");

  await usersCollection().updateOne({ _id: user._id }, { $set: { role: "manager", isActive: true } });
  res.json({ success: true, message: `${user.name} is now a catering manager` });
});

// One manager with their packages and bookings
router.get("/managers/:id", async (req, res) => {
  const user = await usersCollection().findOne({ ...userFilter(req.params.id), role: "manager" }, { projection: publicUserFields });
  if (!user) throw new HttpError(404, "Manager not found");

  const id = String(user._id);
  const [packages, bookings, infoMap] = await Promise.all([
    Package.find({ manager: id, isDeleted: false }).populate("category", "name").sort({ createdAt: -1 }),
    Booking.find({ manager: id }).sort({ createdAt: -1 }).limit(30),
    getManagerInfoMap([id]),
  ]);
  res.json({ success: true, data: { user, business: infoMap.get(id) || null, packages, bookings } });
});

// ---------- Customers ----------
router.get("/customers", async (req, res) => {
  const { page, limit, skip } = getPaging(req.query, 10, 50);
  const filter = { role: "customer" };
  if (req.query.search) {
    const pattern = { $regex: escapeRegex(req.query.search), $options: "i" };
    filter.$or = [{ name: pattern }, { email: pattern }];
  }

  const [items, total] = await Promise.all([
    usersCollection().find(filter).project(publicUserFields).sort({ createdAt: -1 }).skip(skip).limit(limit).toArray(),
    usersCollection().countDocuments(filter),
  ]);
  res.json({ success: true, data: items.map((u) => ({ ...u, id: String(u._id) })), total, page, pages: Math.ceil(total / limit) || 1 });
});

// One user (customer details)
router.get("/users/:id", async (req, res) => {
  const user = await usersCollection().findOne(userFilter(req.params.id), { projection: publicUserFields });
  if (!user) throw new HttpError(404, "User not found");

  const bookings = await Booking.find({ customer: String(user._id) }).sort({ createdAt: -1 }).limit(10);
  res.json({ success: true, data: { user: { ...user, id: String(user._id) }, bookings } });
});

// Change a role (customer, manager or admin)
router.patch("/users/:id/role", async (req, res) => {
  const { role } = req.body;
  if (!ROLES.includes(role)) throw new HttpError(400, "Role must be customer, manager or admin");
  if (req.params.id === req.user.id) throw new HttpError(400, "You cannot change your own role");

  const result = await usersCollection().updateOne(userFilter(req.params.id), { $set: { role } });
  if (result.matchedCount === 0) throw new HttpError(404, "User not found");
  res.json({ success: true, message: `Role changed to ${role}` });
});

// Activate or deactivate an account
router.patch("/users/:id/status", async (req, res) => {
  if (req.params.id === req.user.id) throw new HttpError(400, "You cannot deactivate your own account");

  const result = await usersCollection().updateOne(userFilter(req.params.id), { $set: { isActive: Boolean(req.body.isActive) } });
  if (result.matchedCount === 0) throw new HttpError(404, "User not found");
  res.json({ success: true, message: req.body.isActive ? "Account activated" : "Account deactivated" });
});

export default router;
