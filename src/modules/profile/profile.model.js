import mongoose from "mongoose";

// Business details for a catering manager
const schema = new mongoose.Schema(
  {
    user: { type: String, required: true, unique: true },
    businessName: { type: String, trim: true, default: "" },
    description: { type: String, trim: true, default: "" },
    contactNumber: { type: String, trim: true, default: "" },
    address: { type: String, trim: true, default: "" },
    image: { type: String, trim: true, default: "" },
  },
  { timestamps: true }
);

export const ManagerProfile = mongoose.models.ManagerProfile || mongoose.model("ManagerProfile", schema);
