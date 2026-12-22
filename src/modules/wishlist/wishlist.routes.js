import { Router } from "express";
import mongoose from "mongoose";
import { verifyToken, requireRole } from "../auth/auth.middleware.js";
import { HttpError } from "../../utils/httpError.js";
import { Package } from "../package/package.model.js";
import { WishlistItem } from "./wishlist.model.js";

const router = Router();

// My saved packages
router.get("/", verifyToken, requireRole("customer"), async (req, res) => {
  const items = await WishlistItem.find({ user: req.user.id }).sort({ createdAt: -1 });
  res.json({ success: true, data: items });
});

// Package ids in my wishlist (used by the UI to show saved state)
router.get("/ids", verifyToken, requireRole("customer"), async (req, res) => {
  const items = await WishlistItem.find({ user: req.user.id }).select("package").lean();
  res.json({ success: true, data: items.map((item) => String(item.package)) });
});

// Check if one package is in my wishlist
router.get("/check", verifyToken, requireRole("customer"), async (req, res) => {
  const packageId = req.query.packageId;
  if (!mongoose.Types.ObjectId.isValid(packageId)) {
    return res.json({ success: true, wishlisted: false });
  }
  const exists = await WishlistItem.exists({ user: req.user.id, package: packageId });
  res.json({ success: true, wishlisted: Boolean(exists) });
});

// Save a package to my wishlist
router.post("/", verifyToken, requireRole("customer"), async (req, res) => {
  const pkg = await Package.findOne({
    _id: req.body.packageId,
    isVisible: true,
    isAvailable: true,
    isDeleted: false,
  })
    .populate("category", "name")
    .lean();

  if (!pkg) throw new HttpError(404, "This package is not available");

  const existing = await WishlistItem.findOne({ user: req.user.id, package: pkg._id });
  if (existing) {
    return res.json({ success: true, data: existing, message: "Already in your wishlist" });
  }

  const item = await WishlistItem.create({
    user: req.user.id,
    package: pkg._id,
    packageName: pkg.name,
    packageImage: pkg.images[0] || "",
    pricePerPerson: pkg.pricePerPerson,
    minGuests: pkg.minGuests,
    categoryName: pkg.category?.name || "",
  });

  res.status(201).json({ success: true, data: item });
});

// Remove a package from my wishlist
router.delete("/:packageId", verifyToken, requireRole("customer"), async (req, res) => {
  const result = await WishlistItem.deleteOne({
    user: req.user.id,
    package: req.params.packageId,
  });

  if (result.deletedCount === 0) {
    throw new HttpError(404, "Package not found in your wishlist");
  }

  res.json({ success: true, message: "Removed from wishlist" });
});

export default router;
