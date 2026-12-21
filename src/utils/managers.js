import { ManagerProfile } from "../modules/profile/profile.model.js";
import { usersCollection, toUserId } from "./users.js";

// Returns a Map: managerId -> { id, name, image, businessName, displayName, ... }
export async function getManagerInfoMap(ids) {
  const unique = [...new Set(ids.filter(Boolean).map(String))];
  const map = new Map();
  if (unique.length === 0) return map;

  const [profiles, users] = await Promise.all([
    ManagerProfile.find({ user: { $in: unique } }).lean(),
    usersCollection()
      .find({ $or: [{ _id: { $in: unique.map(toUserId) } }, { _id: { $in: unique } }] })
      .project({ name: 1, email: 1, image: 1 })
      .toArray(),
  ]);

  for (const user of users) {
    map.set(String(user._id), {
      id: String(user._id),
      name: user.name,
      email: user.email,
      image: user.image || "",
      businessName: "",
      description: "",
      contactNumber: "",
      address: "",
      businessImage: "",
      displayName: user.name,
    });
  }
  for (const profile of profiles) {
    const info = map.get(profile.user);
    if (!info) continue;
    info.businessName = profile.businessName;
    info.description = profile.description;
    info.contactNumber = profile.contactNumber;
    info.address = profile.address;
    info.businessImage = profile.image;
    info.displayName = profile.businessName || info.name;
  }
  return map;
}

export async function getManagerInfo(id) {
  const map = await getManagerInfoMap([id]);
  return map.get(String(id)) || null;
}
