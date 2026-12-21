import mongoose from "mongoose";

export const EVENT_TYPES = ["Wedding", "Corporate", "Birthday", "Outdoor", "Family Gathering", "Other"];
export const BOOKING_STATUSES = ["pending", "rejected", "cancelled", "confirmed", "preparation", "in_progress", "completed"];

const schema = new mongoose.Schema(
  {
    // who booked
    customer: { type: String, required: true, index: true },
    customerName: String,
    customerEmail: String,
    customerPhone: String,

    // a copy of the package at booking time, so later edits never change old bookings
    package: { type: mongoose.Schema.Types.ObjectId, ref: "Package", required: true },
    packageName: String,
    packageImage: String,
    categoryName: String,
    pricePerPerson: { type: Number, required: true },
    menuItems: [{ name: String, category: String, _id: false }],
    manager: { type: String, required: true, index: true },
    managerName: String,

    // event details
    eventType: { type: String, enum: EVENT_TYPES, required: true },
    eventDate: { type: Date, required: true },
    location: { type: String, required: true, trim: true },
    guestCount: { type: Number, required: true, min: 1 },
    specialInstructions: { type: String, trim: true, default: "" },

    // always calculated on the server: pricePerPerson x guestCount
    totalAmount: { type: Number, required: true },

    status: { type: String, enum: BOOKING_STATUSES, default: "pending", index: true },
    paymentStatus: { type: String, enum: ["unpaid", "pending", "paid", "failed", "refunded"], default: "unpaid" },
    statusHistory: [{ status: String, at: { type: Date, default: Date.now }, _id: false }],
    rejectReason: { type: String, default: "" },
    completedAt: Date,
    paidAt: Date,

    // admin moderation
    flagged: { type: Boolean, default: false },
    adminNote: { type: String, default: "" },
  },
  { timestamps: true }
);

export const Booking = mongoose.models.Booking || mongoose.model("Booking", schema);
