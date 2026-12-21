// Talks to SSLCommerz. Sandbox is used unless SSLC_IS_LIVE=true.
function baseUrl() {
  if (process.env.SSLC_BASE_URL) return process.env.SSLC_BASE_URL; // only used for automated tests
  return process.env.SSLC_IS_LIVE === "true" ? "https://securepay.sslcommerz.com" : "https://sandbox.sslcommerz.com";
}

// Step 1: ask SSLCommerz for a payment page address
export async function createSession(fields) {
  const body = new URLSearchParams({
    store_id: process.env.SSLC_STORE_ID,
    store_passwd: process.env.SSLC_STORE_PASSWORD,
    currency: "BDT",
    shipping_method: "NO",
    product_category: "Catering",
    product_profile: "general",
    cus_add1: "Dhaka",
    cus_city: "Dhaka",
    cus_postcode: "1000",
    cus_country: "Bangladesh",
    ...fields,
  });

  const response = await fetch(`${baseUrl()}/gwprocess/v4/api.php`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  return response.json();
}

// Step 2: after the customer pays, ask SSLCommerz directly if the payment is real
export async function validatePayment(valId) {
  const url =
    `${baseUrl()}/validator/api/validationserverAPI.php?val_id=${encodeURIComponent(valId)}` +
    `&store_id=${encodeURIComponent(process.env.SSLC_STORE_ID)}` +
    `&store_passwd=${encodeURIComponent(process.env.SSLC_STORE_PASSWORD)}&format=json`;
  const response = await fetch(url);
  return response.json();
}
