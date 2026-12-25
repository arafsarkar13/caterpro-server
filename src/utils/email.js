import nodemailer from "nodemailer";

let transporter;

function getTransporter() {
  if (transporter) return transporter;

  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT || 587);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;

  if (!host || !user || !pass) return null;

  transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  });

  return transporter;
}

// Sends an email if SMTP is configured. Returns true on success, false otherwise.
export async function sendEmail({ to, subject, text, html }) {
  const transport = getTransporter();
  const from = process.env.EMAIL_FROM || process.env.SMTP_USER;

  if (!transport || !from) {
    console.log(`[Email not configured] To: ${to} | Subject: ${subject}`);
    return false;
  }

  try {
    await transport.sendMail({ from, to, subject, text, html });
    return true;
  } catch (error) {
    console.error("Email send failed:", error.message);
    return false;
  }
}

export async function sendBookingRequestEmail({ to, booking }) {
  const subject = `New booking request: ${booking.packageName}`;
  const text = [
    `Hello ${booking.managerName || "Manager"},`,
    "",
    `You have a new booking request for "${booking.packageName}".`,
    `Customer: ${booking.customerName} (${booking.customerEmail})`,
    `Event: ${booking.eventType} on ${new Date(booking.eventDate).toLocaleDateString()}`,
    `Location: ${booking.location}`,
    `Guests: ${booking.guestCount}`,
    `Total: ${booking.totalAmount} BDT`,
    "",
    "Log in to your dashboard to accept or decline this request.",
  ].join("\n");

  return sendEmail({ to, subject, text });
}

export async function sendBookingDecisionEmail({ to, booking, decision, reason, actor = "manager" }) {
  const accepted = decision === "accept";
  const declinedBy = actor === "admin" ? "the platform admin" : "the caterer";
  const subject = accepted
    ? `Booking accepted: ${booking.packageName}`
    : `Booking declined: ${booking.packageName}`;
  const text = [
    `Hello ${booking.customerName || "Customer"},`,
    "",
    accepted
      ? `Good news! Your booking for "${booking.packageName}" was accepted.`
      : `Your booking for "${booking.packageName}" was declined by ${declinedBy}.`,
    reason ? `Reason: ${reason}` : "",
    "",
    accepted
      ? "No payment is needed now. We will notify you when the event is completed and ready for payment."
      : "You can browse other packages on CaterPro.",
  ]
    .filter(Boolean)
    .join("\n");

  return sendEmail({ to, subject, text });
}

export async function sendPaymentEmail({ to, transaction }) {
  const subject = `Payment received: ${transaction.packageName}`;
  const text = [
    `Hello ${transaction.customerName || "Customer"},`,
    "",
    `We received your payment of ${transaction.amount} BDT for "${transaction.packageName}".`,
    `Transaction ID: ${transaction.tranId}`,
    "",
    "Thank you for choosing CaterPro!",
  ].join("\n");

  return sendEmail({ to, subject, text });
}
