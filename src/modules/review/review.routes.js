import { Router } from "express";
import { verifyToken, requireRole } from "../auth/auth.middleware.js";
import { HttpError, getPaging } from "../../utils/httpError.js";
import { Booking } from "../booking/booking.model.js";
import { Review } from "./review.model.js";

const router = Router();

// Public: latest reviews (used for the home page testimonials)
router.get("/", async (req, res) => {
  const { limit } = getPaging(req.query, 6, 20);
  const items = await Review.find().sort({ createdAt: -1 }).limit(limit);
  res.json({ success: true, data: items });
});

// Public: reviews for one package
router.get("/package/:id", async (req, res) => {
  const items = await Review.find({ package: req.params.id }).sort({ createdAt: -1 }).limit(20);
  res.json({ success: true, data: items });
});

// Customer: review a completed and paid booking
router.post("/", verifyToken, requireRole("customer"), async (req, res) => {
  const rating = Number(req.body.rating);
  const comment = String(req.body.comment || "").trim();

  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new HttpError(400, "Choose a rating from 1 to 5");
  if (comment.length < 5 || comment.length > 500) throw new HttpError(400, "Write a review of 5 to 500 characters");

  const booking = await Booking.findOne({ _id: req.body.bookingId, customer: req.user.id });
  if (!booking) throw new HttpError(404, "Booking not found");
  if (booking.status !== "completed" || booking.paymentStatus !== "paid") {
    throw new HttpError(409, "You can review a booking after the event is completed and paid");
  }
  if (await Review.exists({ booking: booking._id })) throw new HttpError(409, "You already reviewed this booking");

  const review = await Review.create({
    booking: booking._id,
    package: booking.package,
    packageName: booking.packageName,
    customer: req.user.id,
    customerName: req.user.name,
    customerImage: req.user.image || "",
    rating,
    comment,
  });
  res.status(201).json({ success: true, data: review });
});

export default router;
