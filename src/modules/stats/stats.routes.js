import { Router } from "express";
import { verifyToken, requireRole } from "../auth/auth.middleware.js";
import { usersCollection } from "../../utils/users.js";
import { Booking } from "../booking/booking.model.js";
import { Package } from "../package/package.model.js";
import { Transaction } from "../payment/payment.model.js";

const router = Router();

const isPaid = { $cond: [{ $eq: ["$paymentStatus", "paid"] }, 1, 0] };
const paidAmount = { $cond: [{ $eq: ["$paymentStatus", "paid"] }, "$totalAmount", 0] };
const awaitingMatch = { status: "completed", paymentStatus: { $nin: ["paid", "refunded"] } };

// Booking stats plus monthly totals from successful payment transactions.
async function bookingAnalytics(match, includeMonthlyRevenue = true) {
  const [bookingResults, monthlyRevenueRows] = await Promise.all([
    Booking.aggregate([
      { $match: match },
      {
        $facet: {
          totals: [{ $group: { _id: null, bookings: { $sum: 1 }, paidBookings: { $sum: isPaid }, revenue: { $sum: paidAmount } } }],
          statusDistribution: [{ $group: { _id: "$status", count: { $sum: 1 } } }, { $sort: { count: -1 } }],
          popularPackages: [
            { $group: { _id: "$package", name: { $first: "$packageName" }, bookings: { $sum: 1 }, revenue: { $sum: paidAmount } } },
            { $sort: { bookings: -1 } },
            { $limit: 5 },
          ],
          bookingsPerManager: [
            { $group: { _id: "$manager", name: { $first: "$managerName" }, bookings: { $sum: 1 }, revenue: { $sum: paidAmount } } },
            { $sort: { bookings: -1 } },
            { $limit: 10 },
          ],
          awaitingList: [
            { $match: awaitingMatch },
            { $sort: { completedAt: -1 } },
            { $limit: 10 },
            { $project: { packageName: 1, customerName: 1, managerName: 1, totalAmount: 1, eventDate: 1 } },
          ],
          awaitingTotals: [{ $match: awaitingMatch }, { $group: { _id: null, count: { $sum: 1 }, amount: { $sum: "$totalAmount" } } }],
        },
      },
    ]),
    includeMonthlyRevenue
      ? Transaction.aggregate([
          { $match: { ...match, status: "paid" } },
          {
            $group: {
              _id: {
                year: { $year: { $ifNull: ["$paidAt", "$createdAt"] } },
                month: { $month: { $ifNull: ["$paidAt", "$createdAt"] } },
              },
              revenue: { $sum: "$amount" },
              bookings: { $sum: 1 },
            },
          },
          { $sort: { "_id.year": 1, "_id.month": 1 } },
        ])
      : Promise.resolve([]),
  ]);

  const result = bookingResults[0];
  const totals = result.totals[0] || { bookings: 0, paidBookings: 0, revenue: 0 };
  const awaiting = result.awaitingTotals[0] || { count: 0, amount: 0 };
  const statusCounts = Object.fromEntries(result.statusDistribution.map((s) => [s._id, s.count]));

  return {
    totalBookings: totals.bookings,
    paidBookings: totals.paidBookings,
    revenue: totals.revenue,
    statusCounts,
    statusDistribution: result.statusDistribution.map((s) => ({ status: s._id, count: s.count })),
    monthlyRevenue: monthlyRevenueRows.map((m) => ({
      label: `${m._id.year}-${String(m._id.month).padStart(2, "0")}`,
      revenue: m.revenue,
      bookings: m.bookings,
    })),
    popularPackages: result.popularPackages.map((p) => ({ id: p._id, name: p.name, bookings: p.bookings, revenue: p.revenue })),
    bookingsPerManager: result.bookingsPerManager.map((m) => ({ id: m._id, name: m.name, bookings: m.bookings, revenue: m.revenue })),
    awaitingPayment: { count: awaiting.count, amount: awaiting.amount, list: result.awaitingList },
  };
}

// ---------- Customer ----------
router.get("/customer", verifyToken, requireRole("customer"), async (req, res) => {
  const [analytics, recent] = await Promise.all([
    bookingAnalytics({ customer: req.user.id }, false),
    Booking.find({ customer: req.user.id }).sort({ createdAt: -1 }).limit(5),
  ]);
  const c = analytics.statusCounts;
  res.json({
    success: true,
    data: {
      totalBookings: analytics.totalBookings,
      pending: c.pending || 0,
      confirmed: (c.confirmed || 0) + (c.preparation || 0) + (c.in_progress || 0),
      completed: c.completed || 0,
      totalPaid: analytics.revenue,
      awaitingPayment: analytics.awaitingPayment,
      statusDistribution: analytics.statusDistribution,
      recent,
    },
  });
});

// ---------- Manager ----------
router.get("/manager", verifyToken, requireRole("manager"), async (req, res) => {
  const [analytics, totalPackages, successfulTransactions] = await Promise.all([
    bookingAnalytics({ manager: req.user.id }),
    Package.countDocuments({ manager: req.user.id, isDeleted: false }),
    Transaction.countDocuments({ manager: req.user.id, status: "paid" }),
  ]);
  const c = analytics.statusCounts;
  res.json({
    success: true,
    data: {
      totalPackages,
      totalBookingRequests: analytics.totalBookings,
      confirmed: (c.confirmed || 0) + (c.preparation || 0) + (c.in_progress || 0),
      completed: c.completed || 0,
      totalRevenue: analytics.revenue,
      successfulTransactions,
      completedAwaitingPayment: analytics.awaitingPayment,
      statusDistribution: analytics.statusDistribution,
      monthlyRevenue: analytics.monthlyRevenue,
      popularPackages: analytics.popularPackages,
    },
  });
});

// ---------- Admin: platform-wide ----------
router.get("/admin", verifyToken, requireRole("admin"), async (req, res) => {
  const [analytics, roleCounts, totalPackages, transactionStatus] = await Promise.all([
    bookingAnalytics({}),
    usersCollection().aggregate([{ $group: { _id: "$role", count: { $sum: 1 } } }]).toArray(),
    Package.countDocuments({ isDeleted: false }),
    Transaction.aggregate([{ $group: { _id: "$status", count: { $sum: 1 }, amount: { $sum: "$amount" } } }]),
  ]);
  const roles = Object.fromEntries(roleCounts.map((r) => [r._id || "customer", r.count]));
  const paid = transactionStatus.find((t) => t._id === "paid");
  const statusCounts = analytics.statusCounts;
  const activeEvents = ["confirmed", "preparation", "in_progress"].reduce((sum, status) => sum + (statusCounts[status] || 0), 0);

  res.json({
    success: true,
    data: {
      totalCustomers: roles.customer || 0,
      totalManagers: roles.manager || 0,
      totalPackages,
      totalBookings: analytics.totalBookings,
      pendingRequests: statusCounts.pending || 0,
      activeEvents,
      totalCompletedEvents: statusCounts.completed || 0,
      totalRevenue: paid?.amount || 0,
      transactionStatus: transactionStatus.map((t) => ({ status: t._id, count: t.count, amount: t.amount })),
      statusDistribution: analytics.statusDistribution,
      monthlyRevenue: analytics.monthlyRevenue,
      popularPackages: analytics.popularPackages,
      bookingsPerManager: analytics.bookingsPerManager,
      awaitingPayment: analytics.awaitingPayment,
    },
  });
});

export default router;
