import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    user: { type: String, required: true, index: true },
    message: { type: String, required: true },
    booking: { type: mongoose.Schema.Types.ObjectId, ref: "Booking" },
    read: { type: Boolean, default: false },
  },
  { timestamps: true }
);

export const Notification = mongoose.models.Notification || mongoose.model("Notification", schema);

// Create a notification without ever breaking the main action if it fails
export async function notify(userId, message, bookingId) {
  try {
    await Notification.create({ user: String(userId), message, booking: bookingId });
  } catch (error) {
    console.error("Notification failed:", error.message);
  }
}
