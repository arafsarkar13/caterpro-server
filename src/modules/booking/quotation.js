import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

const PAGE_WIDTH = 595.28; // A4
const PAGE_HEIGHT = 841.89;
const MARGIN = 50;
const FONT_SIZE = 11;
const LINE_HEIGHT = 16;
const HEADING_SIZE = 16;
const SUBHEADING_SIZE = 13;

function wrapText(text, font, fontSize, maxWidth) {
  const words = String(text || "")
    .split(/\s+/)
    .filter(Boolean);
  const lines = [];
  let current = "";

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(test, fontSize) <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.length ? lines : [""];
}

export async function buildQuotationPdf(booking) {
  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  let page = pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  let y = PAGE_HEIGHT - MARGIN;

  function ensureSpace(height) {
    if (y - height < MARGIN) {
      page = pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
      y = PAGE_HEIGHT - MARGIN;
    }
  }

  function drawText(text, options = {}) {
    const {
      size = FONT_SIZE,
      font: textFont = font,
      color = rgb(0, 0, 0),
      indent = 0,
    } = options;
    const maxWidth = PAGE_WIDTH - 2 * MARGIN - indent;
    const lines = wrapText(text, textFont, size, maxWidth);

    for (const line of lines) {
      ensureSpace(LINE_HEIGHT);
      page.drawText(line, {
        x: MARGIN + indent,
        y,
        size,
        font: textFont,
        color,
      });
      y -= LINE_HEIGHT;
    }
  }

  // Header
  ensureSpace(HEADING_SIZE + LINE_HEIGHT * 3);
  drawText("CaterPro Catering Quotation", { size: HEADING_SIZE, font: boldFont });
  y -= 4;
  drawText(`Quotation No: ${booking._id}`, { font: boldFont });
  drawText(`Issued: ${new Date().toLocaleDateString("en-GB")}`);
  y -= 10;

  // Customer
  drawText("Customer", { size: SUBHEADING_SIZE, font: boldFont });
  drawText(`Name: ${booking.customerName || "Customer"}`);
  if (booking.customerEmail) drawText(`Email: ${booking.customerEmail}`);
  if (booking.customerPhone) drawText(`Phone: ${booking.customerPhone}`);
  y -= 8;

  // Event
  drawText("Event Details", { size: SUBHEADING_SIZE, font: boldFont });
  drawText(`Event Type: ${booking.eventType}`);
  drawText(`Event Date: ${new Date(booking.eventDate).toLocaleDateString("en-GB")}`);
  drawText(`Location: ${booking.location}`);
  drawText(`Guests: ${booking.guestCount}`);
  if (booking.specialInstructions) {
    drawText(`Special Instructions: ${booking.specialInstructions}`);
  }
  y -= 8;

  // Package
  drawText("Package", { size: SUBHEADING_SIZE, font: boldFont });
  drawText(`Package: ${booking.packageName}`);
  if (booking.categoryName) drawText(`Category: ${booking.categoryName}`);
  if (booking.managerName) drawText(`Caterer: ${booking.managerName}`);
  drawText(`Price per person: ${booking.pricePerPerson?.toLocaleString()} BDT`);
  y -= 8;

  // Menu
  drawText("Included Menu", { size: SUBHEADING_SIZE, font: boldFont });
  if (booking.menuItems && booking.menuItems.length) {
    for (const item of booking.menuItems) {
      const category = item.category ? ` (${item.category})` : "";
      drawText(`- ${item.name}${category}`, { indent: 10 });
    }
  } else {
    drawText("No menu items listed.", { indent: 10 });
  }
  y -= 8;

  // Price summary
  drawText("Price Summary", { size: SUBHEADING_SIZE, font: boldFont });
  drawText(`Price per person: ${booking.pricePerPerson?.toLocaleString()} BDT`);
  drawText(`Number of guests: ${booking.guestCount}`);
  drawText(`Total Amount: ${booking.totalAmount?.toLocaleString()} BDT`, {
    size: SUBHEADING_SIZE,
    font: boldFont,
  });
  y -= 8;

  // Terms
  drawText("Terms", { size: SUBHEADING_SIZE, font: boldFont });
  drawText(
    "Payment is due only after the catering service is completed. No advance or partial payment is required."
  );
  drawText("This quotation is valid for the booked event date and guest count.");

  return Buffer.from(await pdfDoc.save());
}
