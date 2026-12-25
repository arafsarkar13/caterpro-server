import { Router } from "express";
import authRoutes from "./modules/auth/auth.routes.js";
import categoryRoutes from "./modules/category/category.routes.js";
import packageRoutes from "./modules/package/package.routes.js";
import bookingRoutes from "./modules/booking/booking.routes.js";
import paymentRoutes from "./modules/payment/payment.routes.js";
import reviewRoutes from "./modules/review/review.routes.js";
import notificationRoutes from "./modules/notification/notification.routes.js";
import profileRoutes from "./modules/profile/profile.routes.js";
import userRoutes from "./modules/user/user.routes.js";
import statsRoutes from "./modules/stats/stats.routes.js";
import aiRoutes from "./modules/ai/ai.routes.js";
import wishlistRoutes from "./modules/wishlist/wishlist.routes.js";
import partnerRoutes from "./modules/partner/partner-application.routes.js";

const router = Router();

router.use(authRoutes);
router.use("/categories", categoryRoutes);
router.use("/packages", packageRoutes);
router.use("/bookings", bookingRoutes);
router.use("/payments", paymentRoutes);
router.use("/reviews", reviewRoutes);
router.use("/notifications", notificationRoutes);
router.use("/manager/profile", profileRoutes);
router.use("/admin/manager-profiles", profileRoutes);
router.use("/admin", userRoutes);
router.use("/stats", statsRoutes);
router.use("/ai", aiRoutes);
router.use("/wishlist", wishlistRoutes);
router.use("/partner-applications", partnerRoutes);

export default router;
