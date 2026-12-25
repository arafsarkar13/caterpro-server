import { Router } from "express";
import mongoose from "mongoose";
import { verifyToken, requireRole } from "../auth/auth.middleware.js";
import { HttpError, escapeRegex, getPaging } from "../../utils/httpError.js";
import { getManagerInfo, getManagerInfoMap } from "../../utils/managers.js";
import { usersCollection, userFilter } from "../../utils/users.js";
import { Package, MENU_CATEGORIES } from "./package.model.js";
import { Category } from "../category/category.model.js";
import { Booking } from "../booking/booking.model.js";

const router = Router();

const isUrl = (text) => /^https?:\/\/\S+$/.test(text);

// Checks the package form and returns ONLY the fields we allow (so nobody can sneak in extra fields)
export async function cleanPackage(body) {
  const name = String(body.name || "").trim();
  const description = String(body.description || "").trim();
  const additionalInfo = String(body.additionalInfo || "").trim();
  const pricePerPerson = Number(body.pricePerPerson);
  const minGuests = Number(body.minGuests);
  const images = Array.isArray(body.images) ? body.images.map((i) => String(i).trim()).filter(Boolean) : [];
  const menuItems = Array.isArray(body.menuItems) ? body.menuItems : [];

  if (name.length < 3 || name.length > 80) throw new HttpError(400, "Package name must be 3 to 80 characters");
  if (description.length < 10 || description.length > 1500) throw new HttpError(400, "Description must be 10 to 1500 characters");
  if (!mongoose.Types.ObjectId.isValid(body.category)) throw new HttpError(400, "Choose a catering category");
  if (!(pricePerPerson >= 1) || pricePerPerson > 100000) throw new HttpError(400, "Enter a valid price per person");
  if (!Number.isInteger(minGuests) || minGuests < 1 || minGuests > 10000) throw new HttpError(400, "Minimum guests must be a whole number from 1 to 10000");
  if (images.length === 0) throw new HttpError(400, "Add at least one package image");
  if (images.length > 5 || images.some((image) => !isUrl(image))) throw new HttpError(400, "Add up to 5 image links that start with http");
  if (additionalInfo.length > 1000) throw new HttpError(400, "Additional information is too long");
  if (menuItems.length === 0) throw new HttpError(400, "Add at least one menu item");
  if (menuItems.length > 60) throw new HttpError(400, "A package can have at most 60 menu items");

  const category = await Category.findById(body.category);
  if (!category) throw new HttpError(400, "That category does not exist");

  const cleanItems = menuItems.map((item, index) => {
    const itemName = String(item.name || "").trim();
    const itemImage = String(item.image || "").trim();
    if (itemName.length < 2) throw new HttpError(400, `Menu item ${index + 1} needs a name`);
    if (!MENU_CATEGORIES.includes(item.category)) throw new HttpError(400, `Menu item "${itemName}" needs a food category`);
    if (itemImage && !isUrl(itemImage)) throw new HttpError(400, `Menu item "${itemName}" has an invalid image link`);
    return {
      name: itemName,
      description: String(item.description || "").trim().slice(0, 300),
      category: item.category,
      image: itemImage,
    };
  });

  return {
    name,
    description,
    category: category._id,
    images,
    pricePerPerson,
    minGuests,
    menuItems: cleanItems,
    additionalInfo,
    isAvailable: body.isAvailable === undefined ? true : Boolean(body.isAvailable),
  };
}

// Managers create packages for themselves; admins must choose an active manager account.
async function resolvePackageManager(req) {
  if (req.user.role === "manager") return req.user.id;

  const managerId = String(req.body.managerId || "").trim();
  if (!managerId) throw new HttpError(400, "Choose the manager this package belongs to");

  const manager = await usersCollection().findOne({ ...userFilter(managerId), role: "manager" });
  if (!manager) throw new HttpError(404, "Manager not found");
  if (manager.isActive === false) throw new HttpError(400, "This manager account is deactivated");

  return String(manager._id);
}

// ---------- Public: search, filter, sort, paginate (done in MongoDB, not in the browser) ----------
router.get("/", async (req, res) => {
  const { search, category, minPrice, maxPrice, sort } = req.query;
  const { page, limit, skip } = getPaging(req.query, 9, 24);

  const filter = { isVisible: true, isAvailable: true, isDeleted: false };
  if (search) filter.name = { $regex: escapeRegex(search), $options: "i" };
  if (category && mongoose.Types.ObjectId.isValid(category)) filter.category = category;

  const price = {};
  if (minPrice !== undefined && minPrice !== "" && !isNaN(minPrice)) price.$gte = Number(minPrice);
  if (maxPrice !== undefined && maxPrice !== "" && !isNaN(maxPrice)) price.$lte = Number(maxPrice);
  if (Object.keys(price).length) filter.pricePerPerson = price;

  const sorts = {
    price_asc: { pricePerPerson: 1, _id: 1 },
    price_desc: { pricePerPerson: -1, _id: 1 },
    newest: { createdAt: -1, _id: 1 },
  };

  const [items, total] = await Promise.all([
    Package.find(filter)
      .select("name description images category pricePerPerson minGuests")
      .populate("category", "name")
      .sort(sorts[sort] || sorts.newest)
      .skip(skip)
      .limit(limit),
    Package.countDocuments(filter),
  ]);

  res.json({ success: true, data: items, total, page, pages: Math.ceil(total / limit) || 1 });
});

// ---------- Manager: my packages ----------
router.get("/mine", verifyToken, requireRole("manager"), async (req, res) => {
  const items = await Package.find({ manager: req.user.id, isDeleted: false })
    .populate("category", "name")
    .sort({ createdAt: -1 });
  res.json({ success: true, data: items });
});

// ---------- Admin: every package on the platform ----------
router.get("/admin/all", verifyToken, requireRole("admin"), async (req, res) => {
  const { search, category, visibility } = req.query;
  const { page, limit, skip } = getPaging(req.query, 10, 50);

  const filter = { isDeleted: false };
  if (search) filter.name = { $regex: escapeRegex(search), $options: "i" };
  if (category && mongoose.Types.ObjectId.isValid(category)) filter.category = category;
  if (visibility === "visible") filter.isVisible = true;
  if (visibility === "hidden") filter.isVisible = false;

  const [items, total] = await Promise.all([
    Package.find(filter).populate("category", "name").sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Package.countDocuments(filter),
  ]);
  const managers = await getManagerInfoMap(items.map((item) => item.manager));
  const data = items.map((item) => ({ ...item, managerName: managers.get(item.manager)?.displayName || "Unknown" }));

  res.json({ success: true, data, total, page, pages: Math.ceil(total / limit) || 1 });
});

// ---------- Admin: one package for editing, including hidden packages ----------
router.get("/admin/:id", verifyToken, requireRole("admin"), async (req, res) => {
  const item = await Package.findOne({ _id: req.params.id, isDeleted: false })
    .populate("category", "name")
    .lean();
  if (!item) throw new HttpError(404, "Package not found");

  const manager = await getManagerInfo(item.manager);
  res.json({
    success: true,
    data: {
      ...item,
      managerName: manager?.displayName || "Unknown",
      managerInfo: manager,
    },
  });
});

// ---------- Public: one package with its full menu and the caterer's details ----------
router.get("/:id", async (req, res) => {
  const item = await Package.findOne({ _id: req.params.id, isVisible: true, isDeleted: false })
    .populate("category", "name")
    .lean();
  if (!item) throw new HttpError(404, "Package not found");

  const manager = await getManagerInfo(item.manager);
  res.json({ success: true, data: { ...item, manager } });
});

// ---------- Manager: create for self; admin: create for an approved manager ----------
router.post("/", verifyToken, requireRole("manager", "admin"), async (req, res) => {
  const data = await cleanPackage(req.body);
  const manager = await resolvePackageManager(req);
  const created = await Package.create({ ...data, manager });
  res.status(201).json({ success: true, data: created });
});

// A package can be changed by its own manager, or by an admin
async function loadEditablePackage(req) {
  const item = await Package.findOne({ _id: req.params.id, isDeleted: false });
  if (!item) throw new HttpError(404, "Package not found");
  if (req.user.role !== "admin" && item.manager !== req.user.id) {
    throw new HttpError(403, "You can only change your own packages");
  }
  return item;
}

router.put("/:id", verifyToken, requireRole("manager", "admin"), async (req, res) => {
  const item = await loadEditablePackage(req);
  item.set(await cleanPackage(req.body));
  await item.save();
  res.json({ success: true, data: item });
});

router.delete("/:id", verifyToken, requireRole("manager", "admin"), async (req, res) => {
  const item = await loadEditablePackage(req);

  // Packages with bookings are hidden instead of erased, so booking history stays correct
  const hasBookings = await Booking.exists({ package: item._id });
  if (hasBookings) {
    item.isDeleted = true;
    item.isVisible = false;
    await item.save();
    return res.json({ success: true, message: "Package removed. Existing bookings keep their history" });
  }

  await item.deleteOne();
  res.json({ success: true, message: "Package deleted" });
});

// ---------- Admin: show or hide a package ----------
router.patch("/:id/visibility", verifyToken, requireRole("admin"), async (req, res) => {
  const item = await Package.findOneAndUpdate(
    { _id: req.params.id, isDeleted: false },
    { isVisible: Boolean(req.body.isVisible) },
    { new: true }
  );
  if (!item) throw new HttpError(404, "Package not found");
  res.json({ success: true, data: item });
});

export default router;
