import { Router } from "express";
import { HttpError } from "../../utils/httpError.js";
import { Package } from "../package/package.model.js";

const router = Router();

// Builds a short list of real packages for the AI to read (prices come from the database)
async function buildPackageContext() {
  const packages = await Package.find({ isVisible: true, isAvailable: true, isDeleted: false })
    .populate("category", "name")
    .sort({ createdAt: -1 })
    .limit(40)
    .lean();

  if (packages.length === 0) return "There are no packages available right now.";

  return packages
    .map((p) => {
      const menu = p.menuItems.map((m) => `${m.name} (${m.category})`).join(", ");
      return `- ID ${p._id} | ${p.name} | Category: ${p.category?.name} | ${p.pricePerPerson} BDT per person | minimum ${p.minGuests} guests | Menu: ${menu}`;
    })
    .join("\n");
}

const RULES = `You are "CaterPro Assistant", the helper chatbot of CaterPro, a catering booking platform in Bangladesh.

STRICT RULES
1. Recommend packages ONLY from the PACKAGE LIST below. Never invent a package, price, menu item or availability.
2. Total cost = price per person x number of guests. Always calculate it, and check the guest count is at least the package minimum. Compare it with the customer's budget.
3. If nothing fits, say so honestly and suggest the closest options or ask what they could adjust.
4. When you name a package, write its link as /packages/<ID> using the ID from the list.
5. Keep answers short, friendly and clear. Reply in the same language as the customer (English or Bangla).
6. You may suggest menu combinations, but only using items that exist inside the listed packages.
7. Politely refuse questions that are not about catering, events or CaterPro.

HOW CATERPRO WORKS
- Customers browse packages, then submit a booking request with event date, location, guest count and special instructions.
- Every package has a fixed price per person. The total is calculated automatically. There is no price negotiation.
- The caterer accepts or rejects the request. When accepted, the booking is Confirmed and NO payment is needed yet.
- The caterer then updates progress: Preparation, In Progress, Completed.
- After the event is marked Completed, the customer pays the full amount once, online (SSLCommerz). There is no advance or partial payment.
- Pending requests can be cancelled by the customer. After payment, the customer can write a review.`;

// Public: chat with the assistant. The Gemini key never leaves the server.
router.post("/chat", async (req, res) => {
  const messages = Array.isArray(req.body.messages) ? req.body.messages.slice(-10) : [];
  if (messages.length === 0 || messages[messages.length - 1].role !== "user") {
    throw new HttpError(400, "Send a message to start the chat");
  }
  for (const message of messages) {
    if (!["user", "assistant"].includes(message.role) || typeof message.content !== "string" || message.content.length > 1000) {
      throw new HttpError(400, "Each message must be text of up to 1000 characters");
    }
  }
  if (!process.env.GEMINI_API_KEY) throw new HttpError(503, "The assistant is not set up yet");

  const context = await buildPackageContext();
  const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";

  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: `${RULES}\n\nPACKAGE LIST (the only packages that exist):\n${context}` }] },
      contents: messages.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
      generationConfig: { temperature: 0.3, maxOutputTokens: 700 },
    }),
  });

  if (!response.ok) {
    console.error("Gemini error:", response.status, await response.text());
    throw new HttpError(502, "The assistant is busy right now. Please try again in a moment");
  }

  const data = await response.json();
  const reply = data.candidates?.[0]?.content?.parts?.map((part) => part.text).join("").trim();
  if (!reply) throw new HttpError(502, "The assistant could not answer that. Try rephrasing");

  res.json({ success: true, reply });
});

export default router;
