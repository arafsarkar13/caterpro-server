import { Router } from "express";
import { verifyToken, requireRole } from "../auth/auth.middleware.js";
import { HttpError } from "../../utils/httpError.js";
import { usersCollection, userFilter } from "../../utils/users.js";
import { ManagerProfile } from "./profile.model.js";

const router = Router();

const emptyProfile = {
  businessName: "",
  description: "",
  contactNumber: "",
  address: "",
  image: "",
};

function cleanProfile(body) {
  const profile = {
    businessName: String(body.businessName || "").trim(),
    description: String(body.description || "").trim(),
    contactNumber: String(body.contactNumber || "").trim(),
    address: String(body.address || "").trim(),
    image: String(body.image || "").trim(),
  };

  if (profile.businessName.length < 3 || profile.businessName.length > 80) {
    throw new HttpError(400, "Business name must be 3 to 80 characters");
  }
  if (profile.description.length > 600) throw new HttpError(400, "Description is too long");
  if (profile.contactNumber && !/^\+?[0-9]{10,15}$/.test(profile.contactNumber)) {
    throw new HttpError(400, "Enter a valid contact number");
  }
  if (profile.address.length > 200) throw new HttpError(400, "Address is too long");
  if (profile.image && !/^https?:\/\/\S+$/.test(profile.image)) {
    throw new HttpError(400, "Image must be a full link starting with http");
  }

  return profile;
}

async function findManager(id) {
  const manager = await usersCollection().findOne({ ...userFilter(id), role: "manager" });
  if (!manager) throw new HttpError(404, "Manager not found");
  return String(manager._id);
}

// Manager: read and update my business details
router.get("/", verifyToken, requireRole("manager"), async (req, res) => {
  const profile = await ManagerProfile.findOne({ user: req.user.id });
  res.json({ success: true, data: profile || { user: req.user.id, ...emptyProfile } });
});

router.put("/", verifyToken, requireRole("manager"), async (req, res) => {
  const profile = await ManagerProfile.findOneAndUpdate(
    { user: req.user.id },
    cleanProfile(req.body),
    { new: true, upsert: true, runValidators: true }
  );
  res.json({ success: true, data: profile });
});

// Admin: read and update a manager's business profile
router.get("/:id", verifyToken, requireRole("admin"), async (req, res) => {
  const user = await findManager(req.params.id);
  const profile = await ManagerProfile.findOne({ user });
  res.json({ success: true, data: profile || { user, ...emptyProfile } });
});

router.put("/:id", verifyToken, requireRole("admin"), async (req, res) => {
  const user = await findManager(req.params.id);
  const profile = await ManagerProfile.findOneAndUpdate(
    { user },
    cleanProfile(req.body),
    { new: true, upsert: true, runValidators: true }
  );
  res.json({ success: true, data: profile });
});

export default router;
