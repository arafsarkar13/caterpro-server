import mongoose from "mongoose";

// BetterAuth keeps users in the "user" collection. We read it directly here.
export const usersCollection = () => mongoose.connection.db.collection("user");

export function toUserId(id) {
  return mongoose.Types.ObjectId.isValid(id) ? new mongoose.Types.ObjectId(id) : id;
}

// Matches the id whether it is stored as an ObjectId or as text
export function userFilter(id) {
  return { $or: [{ _id: toUserId(id) }, { _id: String(id) }] };
}

export const publicUserFields = { name: 1, email: 1, image: 1, role: 1, isActive: 1, phone: 1, createdAt: 1 };

export function findUserById(id) {
  return usersCollection().findOne(userFilter(id), { projection: publicUserFields });
}
