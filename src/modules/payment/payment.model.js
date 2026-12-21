import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    tranId: { type: String, required: true, unique: true }, // unique ID for every payment attempt
    booking: { type: mongoose.Schema.Types.ObjectId, ref: "Booking", required: true },
    customer: { type: String, required: true, index: true },
    customerName: String,
    customerEmail: String,
    manager: { type: String, required: true, index: true },
    managerName: String,
    packageName: String,
    amount: { type: Number, required: true },
    currency: { type: String, default: "BDT" },
    status: { type: String, enum: ["pending", "paid", "failed", "cancelled", "refunded"], default: "pending" },
    method: { type: String, default: "" },
    valId: String,
    bankTranId: String,
    paidAt: Date,
    gatewayResponse: mongoose.Schema.Types.Mixed,
  },
  { timestamps: true }
);

// The database itself refuses a second "paid" payment for the same booking
schema.index({ booking: 1 }, { unique: true, partialFilterExpression: { status: "paid" } });

export const Transaction = mongoose.models.Transaction || mongoose.model("Transaction", schema);
