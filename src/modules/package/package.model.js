import mongoose from "mongoose";

export const MENU_CATEGORIES = ["Appetizer", "Main Course", "Side Dish", "Dessert", "Beverage", "Other"];

// Menu items live INSIDE the package (there is no separate menu collection)
const menuItemSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  description: { type: String, trim: true, default: "" },
  category: { type: String, enum: MENU_CATEGORIES, default: "Main Course" },
  image: { type: String, trim: true, default: "" },
});

const schema = new mongoose.Schema(
  {
    manager: { type: String, required: true, index: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, required: true, trim: true },
    category: { type: mongoose.Schema.Types.ObjectId, ref: "Category", required: true },
    images: { type: [String], default: [] },
    pricePerPerson: { type: Number, required: true, min: 1 },
    minGuests: { type: Number, required: true, min: 1 },
    menuItems: { type: [menuItemSchema], default: [] },
    additionalInfo: { type: String, trim: true, default: "" },
    isAvailable: { type: Boolean, default: true }, // the manager can pause bookings
    isVisible: { type: Boolean, default: true }, // the admin can hide a package
    isDeleted: { type: Boolean, default: false }, // soft delete keeps booking history safe
  },
  { timestamps: true }
);

export const Package = mongoose.models.Package || mongoose.model("Package", schema);
