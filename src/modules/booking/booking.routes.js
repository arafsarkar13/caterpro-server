import { Router } from "express";
import mongoose from "mongoose";
import { verifyToken, requireRole } from "../auth/auth.middleware.js";
import { HttpError, escapeRegex, getPaging } from "../../utils/httpError.js";
import { getManagerInfo } from "../../utils/managers.js";
import { Booking, EVENT_TYPES, BOOKING_STATUSES } from "./booking.model.js";
import { Package } from "../package/package.model.js";
import { Transaction } from "../payment/payment.model.js";
import { Review } from "../review/review.model.js";
import { notify } from "../notification/notification.model.js";
import { buildQuotationPdf } from "./quotation.js";
import {
  sendBookingRequestEmail,
  sendBookingDecisionEmail,
} from "../../utils/email.js";

const router = Router();

// Checks the booking form. Returns clean values, or throws a friendly error.
export function cleanBooking(body, pkg) {
  const eventType = body.eventType;
  const location = String(body.location || "").trim();
  const specialInstructions = String(body.specialInstructions || "").trim();
  const guestCount = Number(body.guestCount);
  const eventDate = new Date(body.eventDate);

  if (!EVENT_TYPES.includes(eventType)) throw new HttpError(400, "Choose an event type");
  if (location.length < 5 || location.length > 200) throw new HttpError(400, "Enter the event location (5 to 200 characters)");
  if (specialInstructions.length > 800) throw new HttpError(400, "Special instructions are too long");
  if (!Number.isInteger(guestCount) || guestCount < 1 || guestCount > 10000) {
    throw new HttpError(400, "Guest count must be a whole number");
  }
  if (guestCount < pkg.minGuests) throw new HttpError(400, `This package needs at least ${pkg.minGuests} guests`);

  if (isNaN(eventDate.getTime())) throw new HttpError(400, "Choose a valid event date");
  const earliest = new Date();
  earliest.setHours(0, 0, 0, 0);
  earliest.setDate(earliest.getDate() + 1);
  const latest = new Date();
  latest.setFullYear(latest.getFullYear() + 2);
  if (eventDate < earliest) throw new HttpError(400, "The event date must be tomorrow or later");
  if (eventDate > latest) throw new HttpError(400, "The event date is too far in the future");

  return { eventType, location, specialInstructions, guestCount, eventDate };
}

function addHistory(status) {
  return { $push: { statusHistory: { status, at: new Date() } } };
}

function applyStatusFilter(req, filter) {
  if (!req.query.status) return;
  const list = String(req.query.status).split(",").filter((s) => BOOKING_STATUSES.includes(s));
  if (list.length) filter.status = { $in: list };
}

function monthBounds(month) {
  let start;
  let end;

  if (/^\d{4}-\d{2}$/.test(String(month || ""))) {
    start = new Date(`${month}-01T00:00:00.000Z`);
    end = new Date(start);
    end.setUTCMonth(end.getUTCMonth() + 1);
  } else {
    start = new Date();
    start.setUTCDate(1);
    start.setUTCHours(0, 0, 0, 0);
    end = new Date(start);
    end.setUTCMonth(end.getUTCMonth() + 1);
  }

  return { start, end };
}

async function sendBookingList(req, res, baseFilter = {}) {
  const filter = { ...baseFilter };
  applyStatusFilter(req, filter);
  if (req.user.role === "admin" && req.query.manager) filter.manager = String(req.query.manager);

  const items = await Booking.find(filter).sort({ eventDate: 1 });
  res.json({ success: true, data: items });
}

// ---------- Customer: create a booking ----------
router.post("/", verifyToken, requireRole("customer"), async (req, res) => {
  const pkg = await Package.findOne({
    _id: req.body.packageId,
    isVisible: true,
    isAvailable: true,
    isDeleted: false,
  }).populate("category", "name");
  if (!pkg) throw new HttpError(404, "This package is not available for booking");

  const details = cleanBooking(req.body, pkg);
  const manager = await getManagerInfo(pkg.manager);

  const booking = await Booking.create({
    ...details,
    customer: req.user.id,
    customerName: req.user.name,
    customerEmail: req.user.email,
    customerPhone: req.user.phone || "",
    package: pkg._id,
    packageName: pkg.name,
    packageImage: pkg.images[0] || "",
    categoryName: pkg.category?.name || "",
    pricePerPerson: pkg.pricePerPerson, // taken from the database, never from the browser
    menuItems: pkg.menuItems.map((item) => ({ name: item.name, category: item.category })),
    manager: pkg.manager,
    managerName: manager?.displayName || "Caterer",
    totalAmount: pkg.pricePerPerson * details.guestCount,
    statusHistory: [{ status: "pending", at: new Date() }],
  });

  await notify(pkg.manager, `New booking request for "${pkg.name}" (${details.guestCount} guests).`, booking._id);
  if (manager?.email) {
    sendBookingRequestEmail({ to: manager.email, booking: booking.toObject() }).catch(() => {});
  }
  res.status(201).json({ success: true, data: booking });
});

// ---------- Customer: my bookings ----------
router.get("/mine", verifyToken, requireRole("customer"), async (req, res) => {
  const filter = { customer: req.user.id };
  if (BOOKING_STATUSES.includes(req.query.status)) filter.status = req.query.status;
  const items = await Booking.find(filter).sort({ createdAt: -1 });
  res.json({ success: true, data: items });
});

// ---------- Manager: requests and events (?status=pending  or  ?status=confirmed,preparation) ----------
router.get("/manager", verifyToken, requireRole("manager"), async (req, res) => {
  const filter = { manager: req.user.id };
  if (req.query.status) {
    const list = String(req.query.status).split(",").filter((s) => BOOKING_STATUSES.includes(s));
    if (list.length) filter.status = { $in: list };
  }
  const items = await Booking.find(filter).sort({ eventDate: 1 });
  res.json({ success: true, data: items });
});

// ---------- Manager: bookings for the event calendar (one month at a time) ----------
router.get("/manager/calendar", verifyToken, requireRole("manager"), async (req, res) => {
  const { start, end } = monthBounds(req.query.month);

  const items = await Booking.find({
    manager: req.user.id,
    status: { $in: ["confirmed", "preparation", "in_progress", "completed"] },
    eventDate: { $gte: start, $lt: end },
  })
    .select("packageName eventDate location guestCount totalAmount status paymentStatus customerName")
    .sort({ eventDate: 1 })
    .lean();

  res.json({
    success: true,
    data: items,
    month: start.toISOString().slice(0, 7),
  });
});

// ---------- Admin: booking requests and active events across the platform ----------
router.get("/admin/requests", verifyToken, requireRole("admin"), async (req, res) => {
  await sendBookingList(req, res);
});

router.get("/admin/events", verifyToken, requireRole("admin"), async (req, res) => {
  await sendBookingList(req, res);
});

// ---------- Admin: event calendar (one month at a time, optionally filtered by manager) ----------
router.get("/admin/calendar", verifyToken, requireRole("admin"), async (req, res) => {
  const { start, end } = monthBounds(req.query.month);
  const filter = {
    status: { $in: ["confirmed", "preparation", "in_progress", "completed"] },
    eventDate: { $gte: start, $lt: end },
  };
  if (req.query.manager) filter.manager = String(req.query.manager);

  const items = await Booking.find(filter)
    .select("packageName eventDate location guestCount totalAmount status paymentStatus customerName managerName")
    .sort({ eventDate: 1 })
    .lean();

  res.json({
    success: true,
    data: items,
    month: start.toISOString().slice(0, 7),
  });
});

// ---------- Admin: all bookings with search and filters ----------
router.get("/", verifyToken, requireRole("admin"), async (req, res) => {
  const { search, manager, status, paymentStatus, from, to, awaiting } = req.query;
  const { page, limit, skip } = getPaging(req.query, 10, 50);

  const filter = {};
  if (search) filter.customerName = { $regex: escapeRegex(search), $options: "i" };
  if (manager) filter.manager = String(manager);
  if (BOOKING_STATUSES.includes(status)) filter.status = status;
  if (["unpaid", "pending", "paid", "failed", "refunded"].includes(paymentStatus)) filter.paymentStatus = paymentStatus;
  if (awaiting === "true") {
    filter.status = "completed";
    filter.paymentStatus = { $nin: ["paid", "refunded"] };
  }
  const dates = {};
  if (from && !isNaN(new Date(from))) dates.$gte = new Date(from);
  if (to && !isNaN(new Date(to))) dates.$lte = new Date(to);
  if (Object.keys(dates).length) filter.eventDate = dates;

  const [items, total] = await Promise.all([
    Booking.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Booking.countDocuments(filter),
  ]);
  res.json({ success: true, data: items, total, page, pages: Math.ceil(total / limit) || 1 });
});

// ---------- Booking details (the customer, the manager of that booking, or an admin) ----------
router.get("/:id", verifyToken, async (req, res) => {
  const booking = await Booking.findById(req.params.id).lean();
  if (!booking) throw new HttpError(404, "Booking not found");

  const allowed =
    req.user.role === "admin" || booking.customer === req.user.id || booking.manager === req.user.id;
  if (!allowed) throw new HttpError(403, "You cannot view this booking");

  const [transactions, review] = await Promise.all([
    Transaction.find({ booking: booking._id }).sort({ createdAt: -1 }).select("-gatewayResponse").lean(),
    Review.findOne({ booking: booking._id }).lean(),
  ]);
  const awaitingPayment = booking.status === "completed" && !["paid", "refunded"].includes(booking.paymentStatus);

  res.json({ success: true, data: { ...booking, transactions, review, awaitingPayment } });
});

// ---------- Download quotation PDF (available once the booking is accepted) ----------
router.get("/:id/quotation", verifyToken, async (req, res) => {
  const booking = await Booking.findById(req.params.id).lean();
  if (!booking) throw new HttpError(404, "Booking not found");

  const allowed =
    req.user.role === "admin" || booking.customer === req.user.id || booking.manager === req.user.id;
  if (!allowed) throw new HttpError(403, "You cannot download this quotation");

  if (["pending", "rejected", "cancelled"].includes(booking.status)) {
    throw new HttpError(409, "Quotation is available after the booking is accepted");
  }

  const pdf = await buildQuotationPdf(booking);
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="quotation-${booking._id}.pdf"`);
  res.send(pdf);
});

// ---------- Customer: cancel while pending ----------
router.patch("/:id/cancel", verifyToken, requireRole("customer"), async (req, res) => {
  const booking = await Booking.findOneAndUpdate(
    { _id: req.params.id, customer: req.user.id, status: "pending" },
    { status: "cancelled", ...addHistory("cancelled") },
    { new: true }
  );
  if (!booking) throw new HttpError(409, "Only your own pending bookings can be cancelled");

  await notify(booking.manager, `A customer cancelled the booking for "${booking.packageName}".`, booking._id);
  res.json({ success: true, data: booking });
});

// ---------- Manager or admin: accept or reject a pending request ----------
router.patch("/:id/decision", verifyToken, requireRole("manager", "admin"), async (req, res) => {
  const { decision, reason } = req.body;
  if (!["accept", "reject"].includes(decision)) throw new HttpError(400, "Decision must be accept or reject");

  const status = decision === "accept" ? "confirmed" : "rejected";
  const update = { status, ...addHistory(status) };
  if (status === "rejected") update.rejectReason = String(reason || "").trim().slice(0, 300);

  const filter = { _id: req.params.id, status: "pending" };
  if (req.user.role === "manager") filter.manager = req.user.id;

  const booking = await Booking.findOneAndUpdate(filter, update, { new: true });
  if (!booking) throw new HttpError(409, "This request is not pending any more");

  await notify(
    booking.customer,
    status === "confirmed"
      ? `Good news! Your booking for "${booking.packageName}" was accepted. No payment is needed now.`
      : `Your booking for "${booking.packageName}" was declined by ${req.user.role === "admin" ? "the platform admin" : "the caterer"}.`,
    booking._id
  );
  if (req.user.role === "admin") {
    await notify(
      booking.manager,
      status === "confirmed"
        ? `Admin accepted the booking request for "${booking.packageName}".`
        : `Admin declined the booking request for "${booking.packageName}".`,
      booking._id
    );
  }
  if (booking.customerEmail) {
    sendBookingDecisionEmail({
      to: booking.customerEmail,
      booking: booking.toObject(),
      decision,
      reason: booking.rejectReason,
      actor: req.user.role,
    }).catch(() => {});
  }
  res.json({ success: true, data: booking });
});

// ---------- Manager or admin: move the event forward  confirmed > preparation > in_progress > completed ----------
const NEXT_STATUS = { confirmed: "preparation", preparation: "in_progress", in_progress: "completed" };

router.patch("/:id/progress", verifyToken, requireRole("manager", "admin"), async (req, res) => {
  const booking = await Booking.findById(req.params.id);
  if (!booking || (req.user.role === "manager" && booking.manager !== req.user.id)) {
    throw new HttpError(404, "Booking not found");
  }

  const next = NEXT_STATUS[booking.status];
  if (!next) throw new HttpError(409, "This booking cannot move forward");
  if (req.body.status !== next) throw new HttpError(400, `The next step must be "${next}"`);

  const update = { status: next, ...addHistory(next) };
  if (next === "completed") update.completedAt = new Date();

  // the "status: booking.status" check stops two clicks from moving the event twice
  const updated = await Booking.findOneAndUpdate({ _id: booking._id, status: booking.status }, update, { new: true });
  if (!updated) throw new HttpError(409, "The booking was just updated. Refresh and try again");

  const messages = {
    preparation: `The caterer started preparing for your event "${updated.packageName}".`,
    in_progress: `Your catering service for "${updated.packageName}" is now in progress.`,
    completed: `Your event "${updated.packageName}" is completed. You can now pay ${updated.totalAmount} BDT.`,
  };
  await notify(updated.customer, messages[next], updated._id);
  if (req.user.role === "admin") {
    await notify(updated.manager, `Admin moved "${updated.packageName}" to ${next.replace(/_/g, " ")}.`, updated._id);
  }
  res.json({ success: true, data: updated });
});

// ---------- Admin: flag a booking, add a note, or cancel a fraudulent unpaid booking ----------
router.patch("/:id/admin", verifyToken, requireRole("admin"), async (req, res) => {
  const booking = await Booking.findById(req.params.id);
  if (!booking) throw new HttpError(404, "Booking not found");

  if (req.body.flagged !== undefined) booking.flagged = Boolean(req.body.flagged);
  if (req.body.adminNote !== undefined) booking.adminNote = String(req.body.adminNote).trim().slice(0, 500);

  if (req.body.cancel) {
    if (booking.paymentStatus === "paid") throw new HttpError(409, "A paid booking cannot be cancelled");
    if (["cancelled", "rejected", "completed"].includes(booking.status)) throw new HttpError(409, "This booking is already closed");
    booking.status = "cancelled";
    booking.statusHistory.push({ status: "cancelled", at: new Date() });
    await notify(booking.customer, `Your booking for "${booking.packageName}" was cancelled by the admin.`, booking._id);
    await notify(booking.manager, `The booking for "${booking.packageName}" was cancelled by the admin.`, booking._id);
  }

  await booking.save();
  res.json({ success: true, data: booking });
});

export default router;
