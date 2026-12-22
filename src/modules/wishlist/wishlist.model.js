import mongoose from "mongoose";

// A customer's saved favorite packages
const schema = new mongoose.Schema(
  {
    user: { type: String, required: true, index: true },
    package: { type: mongoose.Schema.Types.ObjectId, ref: "Package", required: true },
    packageName: String,
    packageImage: String,
    pricePerPerson: Number,
    minGuests: Number,
    categoryName: String,
  },
  { timestamps: true }
);

schema.index({ user: 1, package: 1 }, { unique: true });

export const WishlistItem = mongoose.models.WishlistItem || mongoose.model("WishlistItem", schema);
