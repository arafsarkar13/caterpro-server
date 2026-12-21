import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { connectDB } from "../../config/db.js";

// The client app (Next.js + BetterAuth) signs the login token. We check it using its public keys.
function authUrl() {
  return (process.env.AUTH_URL || "").replace(/\/+$/, "");
}

class TokenError extends Error {}

let keyCache = new Map();
let lastFetch = 0;

async function refreshKeys() {
  const response = await fetch(`${authUrl()}/api/auth/jwks`);
  if (!response.ok) throw new Error("Could not load signing keys");

  const { keys } = await response.json();
  const fresh = new Map();
  for (const jwk of keys) {
    fresh.set(jwk.kid, crypto.createPublicKey({ key: jwk, format: "jwk" }));
  }
  keyCache = fresh;
  lastFetch = Date.now();
}

async function getKey(kid) {
  // Reload the keys when we meet an unknown key id (at most once a minute)
  if (!keyCache.has(kid) && Date.now() - lastFetch > 60 * 1000) {
    await refreshKeys();
  }
  return keyCache.get(kid);
}

// Checks signature, expiry, issuer and audience. Returns the token payload.
export async function verifyJwt(token) {
  const decoded = jwt.decode(token, { complete: true });
  if (!decoded?.header?.kid) throw new TokenError("Invalid token");

  const key = await getKey(decoded.header.kid);
  if (!key) throw new TokenError("Unknown signing key");

  return jwt.verify(token, key, {
    algorithms: ["RS256"],
    issuer: authUrl(),
    audience: authUrl(),
  });
}

async function findUser(id) {
  const users = mongoose.connection.db.collection("user");
  const objectId = mongoose.Types.ObjectId.isValid(id) ? new mongoose.Types.ObjectId(id) : null;
  const query = objectId ? { $or: [{ _id: objectId }, { _id: id }] } : { _id: id };
  return users.findOne(query);
}

// Use on any route that needs a logged-in user. Adds req.user = { id, email, name, role }.
export async function verifyToken(req, res, next) {
  const header = req.headers.authorization || "";
  if (!header.startsWith("Bearer ")) {
    return res.status(401).json({ success: false, message: "Please log in to continue" });
  }

  let payload;
  try {
    payload = await verifyJwt(header.slice(7));
  } catch (error) {
    const badToken =
      error instanceof TokenError ||
      error.name === "JsonWebTokenError" ||
      error.name === "TokenExpiredError" ||
      error.name === "NotBeforeError";
    if (badToken) {
      const message = error.name === "TokenExpiredError" ? "Session expired. Please log in again" : "Invalid login token";
      return res.status(401).json({ success: false, message });
    }
    console.error(error);
    return res.status(503).json({ success: false, message: "Could not verify your login right now" });
  }

  try {
    // Look up the account so a role change or a deactivation applies immediately
    await connectDB();
    const user = await findUser(payload.sub);

    if (!user) return res.status(401).json({ success: false, message: "Account not found" });
    if (user.isActive === false) {
      return res.status(403).json({ success: false, message: "Your account is deactivated" });
    }

    req.user = {
      id: payload.sub,
      email: user.email,
      name: user.name,
      image: user.image || "",
      phone: user.phone || "",
      role: user.role || "customer",
    };
    next();
  } catch (error) {
    console.error(error);
    res.status(503).json({ success: false, message: "Could not verify your account right now" });
  }
}

// Use after verifyToken:  router.get("/x", verifyToken, requireRole("admin"), handler)
export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: "Please log in to continue" });
    }
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ success: false, message: "You do not have permission to do this" });
    }
    next();
  };
}
