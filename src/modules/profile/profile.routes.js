import { Router } from "express";
import { verifyToken, requireRole } from "../auth/auth.middleware.js";
import { HttpError } from "../../utils/httpError.js";
import { ManagerProfile } from "./profile.model.js";

const router = Router();

// Manager: read and update my business details
router.get("/", verifyToken, requireRole("manager"), async (req, res) => {
  const profile = await ManagerProfile.findOne({ user: req.user.id });
  res.json({ success: true, data: profile || { user: req.user.id, businessName: "", description: "", contactNumber: "", address: "", image: "" } });
});

router.put("/", verifyToken, requireRole("manager"), async (req, res) => {
  const businessName = String(req.body.businessName || "").trim();
  const description = String(req.body.description || "").trim();
  const contactNumber = String(req.body.contactNumber || "").trim();
  const address = String(req.body.address || "").trim();
  const image = String(req.body.image || "").trim();

  if (businessName.length < 3 || businessName.length > 80) throw new HttpError(400, "Business name must be 3 to 80 characters");
  if (description.length > 600) throw new HttpError(400, "Description is too long");
  if (contactNumber && !/^\+?[0-9]{10,15}$/.test(contactNumber)) throw new HttpError(400, "Enter a valid contact number");
  if (address.length > 200) throw new HttpError(400, "Address is too long");
  if (image && !/^https?:\/\/\S+$/.test(image)) throw new HttpError(400, "Image must be a full link starting with http");

  const profile = await ManagerProfile.findOneAndUpdate(
    { user: req.user.id },
    { businessName, description, contactNumber, address, image },
    { new: true, upsert: true, runValidators: true }
  );
  res.json({ success: true, data: profile });
});

export default router;
