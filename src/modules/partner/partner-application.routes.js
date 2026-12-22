import { Router } from "express";
import crypto from "node:crypto";
import { verifyToken, requireRole } from "../auth/auth.middleware.js";
import { HttpError, escapeRegex, getPaging } from "../../utils/httpError.js";
import { PartnerApplication, PARTNER_STATUSES } from "./partner-application.model.js";
import { createSession, validatePayment } from "../payment/sslcommerz.js";
import { notify } from "../notification/notification.model.js";
import { sendEmail } from "../../utils/email.js";
import { usersCollection, userFilter } from "../../utils/users.js";
import { ManagerProfile } from "../profile/profile.model.js";

const router = Router();

const partnerFee = () => Number(process.env.PARTNER_FEE || 1000);
const clientUrl = () => (process.env.AUTH_URL || "").replace(/\/+$/, "");
const serverUrl = () => (process.env.SERVER_URL || "").replace(/\/+$/, "");

function cleanApplication(body) {
  const businessName = String(body.businessName || "").trim();
  const description = String(body.description || "").trim();
  const contactNumber = String(body.contactNumber || "").trim();
  const address = String(body.address || "").trim();
  const image = String(body.image || "").trim();
  const eventTypes = Array.isArray(body.eventTypes)
    ? body.eventTypes.map((t) => String(t).trim()).filter(Boolean)
    : [];

  if (businessName.length < 3 || businessName.length > 80) {
    throw new HttpError(400, "Business name must be 3 to 80 characters");
  }
  if (description.length < 10 || description.length > 1000) {
    throw new HttpError(400, "Description must be 10 to 1000 characters");
  }
  if (contactNumber && !/^\+?[0-9]{10,15}$/.test(contactNumber)) {
    throw new HttpError(400, "Enter a valid contact number");
  }
  if (address.length > 200) throw new HttpError(400, "Address is too long");
  if (image && !/^https?:\/\/\S+$/.test(image)) {
    throw new HttpError(400, "Image must be a full link starting with http");
  }
  if (eventTypes.length > 10) throw new HttpError(400, "Too many event types");

  return { businessName, description, contactNumber, address, image, eventTypes };
}

// Public: current partner registration fee
router.get("/fee", (req, res) => {
  res.json({ success: true, fee: partnerFee() });
});

// ---------- Customer: submit partner application and start payment ----------
router.post("/", verifyToken, requireRole("customer"), async (req, res) => {
  const existing = await PartnerApplication.findOne({
    user: req.user.id,
    status: { $in: ["pending_payment", "pending"] },
  });
  if (existing) {
    throw new HttpError(409, "You already have an application in progress");
  }

  const data = cleanApplication(req.body);
  const fee = partnerFee();
  const tranId = `PA${Date.now()}${crypto.randomInt(1000, 9999)}`;

  const application = await PartnerApplication.create({
    ...data,
    user: req.user.id,
    userName: req.user.name,
    userEmail: req.user.email,
    fee,
    status: "pending_payment",
    tranId,
  });

  const result = await createSession({
    total_amount: String(fee),
    tran_id: tranId,
    success_url: `${serverUrl()}/api/partner-applications/success`,
    fail_url: `${serverUrl()}/api/partner-applications/fail`,
    cancel_url: `${serverUrl()}/api/partner-applications/cancel`,
    ipn_url: `${serverUrl()}/api/partner-applications/ipn`,
    cus_name: req.user.name || "Partner",
    cus_email: req.user.email || "partner@example.com",
    cus_phone: req.user.phone || "01700000000",
    product_name: `CaterPro Partner Registration - ${data.businessName}`,
  });

  if (result.status !== "SUCCESS" || !result.GatewayPageURL) {
    application.status = "failed";
    await application.save();
    throw new HttpError(502, "The payment gateway could not start the payment. Try again");
  }

  application.paymentUrl = result.GatewayPageURL;
  await application.save();

  res.json({ success: true, url: result.GatewayPageURL, applicationId: application._id });
});

// ---------- Customer: my applications ----------
router.get("/mine", verifyToken, requireRole("customer"), async (req, res) => {
  const items = await PartnerApplication.find({ user: req.user.id }).sort({ createdAt: -1 });
  res.json({ success: true, data: items });
});

// ---------- Admin: all applications ----------
router.get("/", verifyToken, requireRole("admin"), async (req, res) => {
  const { status, search } = req.query;
  const { page, limit, skip } = getPaging(req.query, 10, 50);

  const filter = {};
  if (PARTNER_STATUSES.includes(status)) filter.status = status;
  if (search) {
    const pattern = { $regex: escapeRegex(search), $options: "i" };
    filter.$or = [
      { businessName: pattern },
      { userName: pattern },
      { userEmail: pattern },
    ];
  }

  const [items, total] = await Promise.all([
    PartnerApplication.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    PartnerApplication.countDocuments(filter),
  ]);

  res.json({ success: true, data: items, total, page, pages: Math.ceil(total / limit) || 1 });
});

// ---------- Admin: approve application ----------
router.patch("/:id/approve", verifyToken, requireRole("admin"), async (req, res) => {
  const application = await PartnerApplication.findById(req.params.id);
  if (!application) throw new HttpError(404, "Application not found");
  if (application.status !== "pending") {
    throw new HttpError(409, "Only pending applications can be approved");
  }

  application.status = "approved";
  application.reviewedBy = req.user.id;
  application.reviewedAt = new Date();
  await application.save();

  // Upgrade the user to manager and save business details
  await usersCollection().updateOne(userFilter(application.user), {
    $set: { role: "manager", isActive: true },
  });

  await ManagerProfile.findOneAndUpdate(
    { user: application.user },
    {
      businessName: application.businessName,
      description: application.description,
      contactNumber: application.contactNumber,
      address: application.address,
      image: application.image,
    },
    { upsert: true, new: true }
  );

  await notify(
    application.user,
    `Congratulations! Your catering partner application for "${application.businessName}" was approved.`,
    application._id
  );

  if (application.userEmail) {
    sendEmail({
      to: application.userEmail,
      subject: "CaterPro partner application approved",
      text: `Hello ${application.userName || "Partner"},\n\nYour catering partner application for "${application.businessName}" has been approved. You can now log in and manage your packages from the manager dashboard.`,
    }).catch(() => {});
  }

  res.json({ success: true, data: application });
});

// ---------- Admin: reject application ----------
router.patch("/:id/reject", verifyToken, requireRole("admin"), async (req, res) => {
  const application = await PartnerApplication.findById(req.params.id);
  if (!application) throw new HttpError(404, "Application not found");
  if (application.status !== "pending") {
    throw new HttpError(409, "Only pending applications can be rejected");
  }

  application.status = "rejected";
  application.rejectReason = String(req.body.reason || "").trim().slice(0, 300);
  application.reviewedBy = req.user.id;
  application.reviewedAt = new Date();
  await application.save();

  await notify(
    application.user,
    `Your catering partner application for "${application.businessName}" was declined.`,
    application._id
  );

  if (application.userEmail) {
    sendEmail({
      to: application.userEmail,
      subject: "CaterPro partner application declined",
      text: `Hello ${application.userName || "Partner"},\n\nYour catering partner application for "${application.businessName}" was declined.${application.rejectReason ? `\n\nReason: ${application.rejectReason}` : ""}`,
    }).catch(() => {});
  }

  res.json({ success: true, data: application });
});

// ---------- SSLCommerz callbacks ----------
async function confirmPartnerPayment(application, valId) {
  if (["pending", "approved", "rejected"].includes(application.status)) return true;
  if (!valId) return false;

  const check = await validatePayment(valId);
  const valid = ["VALID", "VALIDATED"].includes(check.status);
  const sameTransaction = check.tran_id === application.tranId;
  const sameAmount = Math.abs(Number(check.amount) - application.fee) < 0.01;
  const sameCurrency = check.currency_type === "BDT";

  if (!valid || !sameTransaction || !sameAmount || !sameCurrency) return false;

  const updated = await PartnerApplication.findOneAndUpdate(
    { _id: application._id, status: "pending_payment" },
    {
      status: "pending",
      paidAt: new Date(),
      valId,
      gatewayResponse: check,
    },
    { new: true }
  );

  if (updated) {
    await notify(
      updated.user,
      `Payment received for your catering partner application "${updated.businessName}". It is now awaiting admin approval.`,
      updated._id
    );
    if (updated.userEmail) {
      sendEmail({
        to: updated.userEmail,
        subject: "Partner application payment received",
        text: `Hello ${updated.userName || "Partner"},\n\nWe received your payment of ${updated.fee} BDT for the catering partner application "${updated.businessName}". It is now awaiting admin approval.`,
      }).catch(() => {});
    }
  }

  return Boolean(updated);
}

async function handleReturn(req, res, outcome) {
  const body = { ...req.query, ...req.body };
  const application = body.tran_id
    ? await PartnerApplication.findOne({ tranId: String(body.tran_id) })
    : null;

  if (!application) return res.redirect(`${clientUrl()}/become-partner?payment=failed`);
  const back = (state) => res.redirect(`${clientUrl()}/become-partner?payment=${state}`);

  if (outcome === "success") {
    const ok = await confirmPartnerPayment(application, body.val_id);
    if (!ok) {
      await PartnerApplication.updateOne(
        { _id: application._id, status: "pending_payment" },
        { status: "failed" }
      );
    }
    return back(ok ? "success" : "failed");
  }

  const newStatus = outcome === "cancel" ? "cancelled" : "failed";
  await PartnerApplication.updateOne(
    { _id: application._id, status: "pending_payment" },
    { status: newStatus }
  );
  back(outcome === "cancel" ? "cancelled" : "failed");
}

router.all("/success", (req, res) => handleReturn(req, res, "success"));
router.all("/fail", (req, res) => handleReturn(req, res, "fail"));
router.all("/cancel", (req, res) => handleReturn(req, res, "cancel"));

router.post("/ipn", async (req, res) => {
  const application = req.body.tran_id
    ? await PartnerApplication.findOne({ tranId: String(req.body.tran_id) })
    : null;
  if (application && ["VALID", "VALIDATED"].includes(req.body.status)) {
    await confirmPartnerPayment(application, req.body.val_id);
  }
  res.sendStatus(200);
});

export default router;
