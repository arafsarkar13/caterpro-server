import { Router } from "express";
import { verifyToken, requireRole } from "../auth/auth.middleware.js";
import { HttpError } from "../../utils/httpError.js";
import { Category } from "./category.model.js";
import { Package } from "../package/package.model.js";

const router = Router();

function cleanCategory(body) {
  const name = String(body.name || "").trim();
  const description = String(body.description || "").trim();
  const image = String(body.image || "").trim();

  if (name.length < 3 || name.length > 60) throw new HttpError(400, "Category name must be 3 to 60 characters");
  if (description.length > 300) throw new HttpError(400, "Description can be at most 300 characters");
  if (image && !/^https?:\/\/\S+$/.test(image)) throw new HttpError(400, "Image must be a full link starting with http");

  return { name, description, image };
}

// Public: all categories, each with the number of visible packages
router.get("/", async (req, res) => {
  const [categories, counts] = await Promise.all([
    Category.find().sort({ name: 1 }).lean(),
    Package.aggregate([
      { $match: { isVisible: true, isAvailable: true, isDeleted: false } },
      { $group: { _id: "$category", count: { $sum: 1 } } },
    ]),
  ]);
  const countMap = new Map(counts.map((item) => [String(item._id), item.count]));
  const data = categories.map((category) => ({ ...category, packageCount: countMap.get(String(category._id)) || 0 }));
  res.json({ success: true, data });
});

router.post("/", verifyToken, requireRole("admin"), async (req, res) => {
  const category = await Category.create(cleanCategory(req.body));
  res.status(201).json({ success: true, data: category });
});

router.put("/:id", verifyToken, requireRole("admin"), async (req, res) => {
  const category = await Category.findByIdAndUpdate(req.params.id, cleanCategory(req.body), {
    new: true,
    runValidators: true,
  });
  if (!category) throw new HttpError(404, "Category not found");
  res.json({ success: true, data: category });
});

router.delete("/:id", verifyToken, requireRole("admin"), async (req, res) => {
  const inUse = await Package.exists({ category: req.params.id });
  if (inUse) throw new HttpError(400, "This category still has packages. Move or remove them first");

  const category = await Category.findByIdAndDelete(req.params.id);
  if (!category) throw new HttpError(404, "Category not found");
  res.json({ success: true, message: "Category deleted" });
});

export default router;
