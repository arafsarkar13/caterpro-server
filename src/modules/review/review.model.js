import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    booking: { type: mongoose.Schema.Types.ObjectId, ref: "Booking", required: true, unique: true }, // one review per booking
    package: { type: mongoose.Schema.Types.ObjectId, ref: "Package", required: true, index: true },
    packageName: String,
    customer: { type: String, required: true },
    customerName: String,
    customerImage: String,
    rating: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String, required: true, trim: true, maxlength: 500 },
  },
  { timestamps: true }
);

export const Review = mongoose.models.Review || mongoose.model("Review", schema);
