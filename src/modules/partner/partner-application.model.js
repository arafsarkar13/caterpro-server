import mongoose from "mongoose";

export const PARTNER_STATUSES = [
  "pending_payment",
  "pending",
  "approved",
  "rejected",
  "cancelled",
  "failed",
];

const schema = new mongoose.Schema(
  {
    user: { type: String, required: true, index: true },
    userName: String,
    userEmail: String,

    businessName: { type: String, required: true, trim: true },
    description: { type: String, trim: true, default: "" },
    contactNumber: { type: String, trim: true, default: "" },
    address: { type: String, trim: true, default: "" },
    image: { type: String, trim: true, default: "" },
    eventTypes: [{ type: String, trim: true }],

    status: { type: String, enum: PARTNER_STATUSES, default: "pending_payment", index: true },
    fee: { type: Number, required: true },
    currency: { type: String, default: "BDT" },

    tranId: { type: String, unique: true, sparse: true },
    paymentUrl: String,
    valId: String,
    paidAt: Date,
    gatewayResponse: mongoose.Schema.Types.Mixed,

    reviewedBy: String,
    reviewedAt: Date,
    rejectReason: { type: String, default: "" },
  },
  { timestamps: true }
);

export const PartnerApplication =
  mongoose.models.PartnerApplication || mongoose.model("PartnerApplication", schema);
