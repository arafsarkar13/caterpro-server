import "dotenv/config";
import express from "express";
import cors from "cors";
import { connectDB } from "./config/db.js";
import routes from "./routes.js";
import { HttpError } from "./utils/httpError.js";

const app = express();

const allowedOrigins = (process.env.CLIENT_URL || "http://localhost:3000")
  .split(",")
  .map((origin) => origin.trim());

app.use(cors({ origin: allowedOrigins, credentials: true }));
app.use(express.json());
app.use(express.urlencoded({ extended: true })); // SSLCommerz sends form data

// Health check: confirms the server is up and tells us whether MongoDB is reachable.
async function health(req, res) {
  let database = "not connected";
  try {
    await connectDB();
    database = "connected";
  } catch (error) {
    database = process.env.MONGODB_URI ? "connection failed" : "not configured";
  }
  res.json({ status: "ok", service: "CaterPro API", database });
}

app.get("/", health);
app.get("/api/health", health);

// Every other API route needs the database
app.use("/api", async (req, res, next) => {
  try {
    await connectDB();
    next();
  } catch (error) {
    console.error(error);
    res.status(503).json({ success: false, message: "Database is not available right now" });
  }
});

app.use("/api", routes);

// Unknown route
app.use((req, res) => {
  res.status(404).json({ success: false, message: "Route not found" });
});

// Unexpected errors
app.use((err, req, res, next) => {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ success: false, message: err.message });
  }
  if (err.name === "ValidationError") {
    return res.status(400).json({ success: false, message: Object.values(err.errors)[0]?.message || "Invalid data" });
  }
  if (err.name === "CastError") {
    return res.status(400).json({ success: false, message: "Invalid id" });
  }
  if (err.code === 11000) {
    return res.status(409).json({ success: false, message: "That already exists" });
  }
  console.error(err);
  res.status(500).json({ success: false, message: "Something went wrong on the server" });
});

export default app;
