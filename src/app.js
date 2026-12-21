import "dotenv/config";
import express from "express";
import cors from "cors";
import { connectDB } from "./config/db.js";
import authRoutes from "./modules/auth/auth.routes.js";

const app = express();

const allowedOrigins = (process.env.CLIENT_URL || "http://localhost:3000")
  .split(",")
  .map((origin) => origin.trim());

app.use(cors({ origin: allowedOrigins, credentials: true }));
app.use(express.json());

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
app.use("/api", authRoutes);

// Unknown route
app.use((req, res) => {
  res.status(404).json({ success: false, message: "Route not found" });
});

// Unexpected errors
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ success: false, message: "Something went wrong on the server" });
});

export default app;
