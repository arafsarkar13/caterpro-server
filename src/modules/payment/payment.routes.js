import { Router } from "express";
import crypto from "node:crypto";
import { verifyToken, requireRole } from "../auth/auth.middleware.js";
import { HttpError, escapeRegex, getPaging } from "../../utils/httpError.js";
import { Booking } from "../booking/booking.model.js";
import { Transaction } from "./payment.model.js";
import { createSession, validatePayment } from "./sslcommerz.js";
import { notify } from "../notification/notification.model.js";
import { sendPaymentEmail } from "../../utils/email.js";

const router = Router();

const clientUrl = () => (process.env.AUTH_URL || "").replace(/\/+$/, "");
const serverUrl = () => (process.env.SERVER_URL || "").replace(/\/+$/, "");
const awaitingPaymentMatch = { status: "completed", paymentStatus: { $nin: ["paid", "refunded"] } };

// ---------- Customer: start a payment ----------
router.post("/init", verifyToken, requireRole("customer"), async (req, res) => {
  const booking = await Booking.findOne({ _id: req.body.bookingId, customer: req.user.id });
  if (!booking) throw new HttpError(404, "Booking not found");

  // Payment is only allowed after the manager marks the event Completed
  if (booking.status !== "completed") throw new HttpError(409, "You can pay only after the event is completed");
  if (booking.paymentStatus === "paid") throw new HttpError(409, "This booking is already paid");
  if (booking.paymentStatus === "refunded") throw new HttpError(409, "This booking was refunded");
  if (!process.env.SSLC_STORE_ID || !process.env.SSLC_STORE_PASSWORD || !serverUrl()) {
    throw new HttpError(503, "Online payment is not set up yet");
  }

  // Old unfinished attempts are closed so only one is active
  await Transaction.updateMany({ booking: booking._id, status: "pending" }, { status: "cancelled" });

  const tranId = `CP${Date.now()}${crypto.randomInt(1000, 9999)}`;
  const transaction = await Transaction.create({
    tranId,
    booking: booking._id,
    customer: booking.customer,
    customerName: booking.customerName,
    customerEmail: booking.customerEmail,
    manager: booking.manager,
    managerName: booking.managerName,
    packageName: booking.packageName,
    amount: booking.totalAmount, // from the database, never from the browser
  });

  const result = await createSession({
    total_amount: String(booking.totalAmount),
    tran_id: tranId,
    success_url: `${serverUrl()}/api/payments/success`,
    fail_url: `${serverUrl()}/api/payments/fail`,
    cancel_url: `${serverUrl()}/api/payments/cancel`,
    ipn_url: `${serverUrl()}/api/payments/ipn`,
    cus_name: booking.customerName || "Customer",
    cus_email: booking.customerEmail || "customer@example.com",
    cus_phone: booking.customerPhone || "01700000000",
    product_name: booking.packageName,
  });

  if (result.status !== "SUCCESS" || !result.GatewayPageURL) {
    transaction.status = "failed";
    await transaction.save();
    throw new HttpError(502, "The payment gateway could not start the payment. Try again");
  }

  booking.paymentStatus = "pending";
  await booking.save();
  res.json({ success: true, url: result.GatewayPageURL });
});

// Marks a payment as Paid ONLY after SSLCommerz confirms it. Returns true or false.
async function confirmPayment(transaction, valId) {
  if (transaction.status === "paid") return true;
  if (!valId) return false;

  const check = await validatePayment(valId);
  const valid = ["VALID", "VALIDATED"].includes(check.status);
  const sameTransaction = check.tran_id === transaction.tranId;
  const sameAmount = Math.abs(Number(check.amount) - transaction.amount) < 0.01; // compared with OUR saved amount
  const sameCurrency = check.currency_type === "BDT";

  if (!valid || !sameTransaction || !sameAmount || !sameCurrency) return false;

  try {
    // "status: not paid" makes sure only one request can win, even if the callback arrives twice
    const updated = await Transaction.findOneAndUpdate(
      { _id: transaction._id, status: { $ne: "paid" } },
      {
        status: "paid",
        paidAt: new Date(),
        valId,
        method: check.card_issuer || check.card_type || "",
        bankTranId: check.bank_tran_id,
        gatewayResponse: check,
      },
      { new: true }
    );
    if (updated) {
      await Booking.updateOne({ _id: transaction.booking }, { paymentStatus: "paid", paidAt: new Date() });
      await notify(transaction.customer, `Payment of ${transaction.amount} BDT received. Thank you!`, transaction.booking);
      await notify(transaction.manager, `Payment of ${transaction.amount} BDT received for "${transaction.packageName}".`, transaction.booking);
      if (transaction.customerEmail) {
        sendPaymentEmail({ to: transaction.customerEmail, transaction: updated.toObject() }).catch(() => {});
      }
    }
    return true;
  } catch (error) {
    // the database blocked a second paid payment for the same booking
    if (error.code === 11000) return false;
    throw error;
  }
}

// SSLCommerz sends the customer's browser back here after paying (as a form POST)
async function handleReturn(req, res, outcome) {
  const body = { ...req.query, ...req.body };
  const transaction = body.tran_id ? await Transaction.findOne({ tranId: String(body.tran_id) }) : null;

  if (!transaction) return res.redirect(`${clientUrl()}/dashboard/customer/bookings?payment=failed`);
  const back = (state) => res.redirect(`${clientUrl()}/dashboard/customer/bookings/${transaction.booking}?payment=${state}`);

  if (outcome === "success") {
    const ok = await confirmPayment(transaction, body.val_id);
    if (!ok) {
      await Transaction.updateOne({ _id: transaction._id, status: "pending" }, { status: "failed" });
      await Booking.updateOne({ _id: transaction.booking, paymentStatus: { $ne: "paid" } }, { paymentStatus: "failed" });
    }
    return back(ok ? "success" : "failed");
  }

  const newStatus = outcome === "cancel" ? "cancelled" : "failed";
  await Transaction.updateOne({ _id: transaction._id, status: "pending" }, { status: newStatus });
  await Booking.updateOne(
    { _id: transaction.booking, paymentStatus: { $ne: "paid" } },
    { paymentStatus: outcome === "cancel" ? "unpaid" : "failed" }
  );
  back(outcome === "cancel" ? "cancelled" : "failed");
}

router.all("/success", (req, res) => handleReturn(req, res, "success"));
router.all("/fail", (req, res) => handleReturn(req, res, "fail"));
router.all("/cancel", (req, res) => handleReturn(req, res, "cancel"));

// SSLCommerz also calls this directly from its server (a second safety net)
router.post("/ipn", async (req, res) => {
  const transaction = req.body.tran_id ? await Transaction.findOne({ tranId: String(req.body.tran_id) }) : null;
  if (transaction && ["VALID", "VALIDATED"].includes(req.body.status)) {
    await confirmPayment(transaction, req.body.val_id);
  }
  res.sendStatus(200);
});

// ---------- Payment history ----------
router.get("/mine", verifyToken, requireRole("customer"), async (req, res) => {
  const items = await Transaction.find({ customer: req.user.id }).select("-gatewayResponse").sort({ createdAt: -1 });
  res.json({ success: true, data: items });
});

router.get("/manager", verifyToken, requireRole("manager"), async (req, res) => {
  const [items, awaiting] = await Promise.all([
    Transaction.find({ manager: req.user.id }).select("-gatewayResponse").sort({ createdAt: -1 }),
    Booking.find({ manager: req.user.id, ...awaitingPaymentMatch }).sort({ completedAt: -1 }),
  ]);
  const received = items.filter((t) => t.status === "paid").reduce((sum, t) => sum + t.amount, 0);
  const pending = awaiting.reduce((sum, b) => sum + b.totalAmount, 0);
  res.json({ success: true, data: items, awaitingPayment: awaiting, summary: { received, pending, awaitingCount: awaiting.length } });
});

// ---------- Admin: all transactions ----------
router.get("/", verifyToken, requireRole("admin"), async (req, res) => {
  const { status, search } = req.query;
  const { page, limit, skip } = getPaging(req.query, 10, 50);

  const filter = {};
  if (["pending", "paid", "failed", "cancelled", "refunded"].includes(status)) filter.status = status;
  if (search) {
    const pattern = { $regex: escapeRegex(search), $options: "i" };
    filter.$or = [{ customerName: pattern }, { tranId: pattern }, { managerName: pattern }];
  }

  const [items, total, revenue, awaitingBookings, awaitingTotals] = await Promise.all([
    Transaction.find(filter).select("-gatewayResponse").sort({ createdAt: -1 }).skip(skip).limit(limit),
    Transaction.countDocuments(filter),
    Transaction.aggregate([{ $match: { status: "paid" } }, { $group: { _id: null, total: { $sum: "$amount" } } }]),
    Booking.find(awaitingPaymentMatch)
      .select("packageName customerName managerName totalAmount eventDate completedAt paymentStatus status")
      .sort({ completedAt: -1 })
      .limit(20)
      .lean(),
    Booking.aggregate([{ $match: awaitingPaymentMatch }, { $group: { _id: null, count: { $sum: 1 }, amount: { $sum: "$totalAmount" } } }]),
  ]);

  const awaiting = awaitingTotals[0] || { count: 0, amount: 0 };
  res.json({
    success: true,
    data: items,
    total,
    page,
    pages: Math.ceil(total / limit) || 1,
    totalRevenue: revenue[0]?.total || 0,
    awaitingPayment: awaitingBookings,
    summary: {
      received: revenue[0]?.total || 0,
      pending: awaiting.amount,
      awaitingCount: awaiting.count,
    },
  });
});

// Admin: record that a paid transaction was refunded (the money is returned through SSLCommerz itself)
router.patch("/:id/refund", verifyToken, requireRole("admin"), async (req, res) => {
  const transaction = await Transaction.findOneAndUpdate({ _id: req.params.id, status: "paid" }, { status: "refunded" }, { new: true });
  if (!transaction) throw new HttpError(409, "Only paid transactions can be marked as refunded");
  await Booking.updateOne({ _id: transaction.booking }, { paymentStatus: "refunded" });
  await notify(transaction.customer, `Your payment of ${transaction.amount} BDT was refunded.`, transaction.booking);
  res.json({ success: true, data: transaction });
});

// Transaction details (the customer, the manager, or an admin)
router.get("/:id", verifyToken, async (req, res) => {
  const transaction = await Transaction.findById(req.params.id).select("-gatewayResponse").lean();
  if (!transaction) throw new HttpError(404, "Transaction not found");
  const allowed = req.user.role === "admin" || transaction.customer === req.user.id || transaction.manager === req.user.id;
  if (!allowed) throw new HttpError(403, "You cannot view this transaction");
  res.json({ success: true, data: transaction });
});

export default router;
