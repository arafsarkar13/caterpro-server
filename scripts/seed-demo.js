// Adds demo categories and packages so the website is not empty.
// Before running: register a normal account on the website, then put its email in DEMO_MANAGER_EMAIL in .env
// Run:  npm run seed:demo
import "dotenv/config";
import mongoose from "mongoose";
import { connectDB } from "../src/config/db.js";
import { Category } from "../src/modules/category/category.model.js";
import { Package } from "../src/modules/package/package.model.js";
import { ManagerProfile } from "../src/modules/profile/profile.model.js";
import { usersCollection } from "../src/utils/users.js";

const photo = (id) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=1000&q=80`;
const photos = {
  spread: photo("photo-1555244162-803834f70033"),
  plated: photo("photo-1414235077428-338989a2e8c0"),
  wedding: photo("photo-1519167758481-83f550bb49b3"),
  party: photo("photo-1530103862676-de8c9debad1d"),
  bbq: photo("photo-1555939594-58d7cb561ad1"),
  table: photo("photo-1504674900247-0877df9cc836"),
};

const categories = [
  { name: "Wedding Catering", description: "Grand menus for wedding receptions and holud nights.", image: photos.wedding },
  { name: "Corporate Catering", description: "Reliable lunch and conference catering for teams.", image: photos.plated },
  { name: "Birthday Party Catering", description: "Fun, crowd-pleasing food for birthday celebrations.", image: photos.party },
  { name: "Outdoor Event Catering", description: "Grills and buffets for gardens, picnics and rooftops.", image: photos.bbq },
  { name: "Family Gathering Catering", description: "Home-style feasts for family get-togethers.", image: photos.table },
];

const m = (name, category, description) => ({ name, category, description });

const packages = [
  {
    name: "Royal Wedding Feast", category: "Wedding Catering", price: 1200, min: 150, images: [photos.wedding, photos.spread],
    description: "A full traditional wedding spread with kacchi biryani, roast and a rich dessert table. Includes serving staff and table setup.",
    info: "Includes 6 hours of service and 10 serving staff per 150 guests.",
    menu: [m("Kacchi Biryani", "Main Course", "Fragrant mutton biryani cooked on dum."), m("Chicken Roast", "Main Course", "Soft chicken in a mild korma-style gravy."), m("Beef Rezala", "Main Course", "Slow-cooked beef in a white spiced sauce."), m("Mixed Vegetable", "Side Dish", "Seasonal vegetables with light spices."), m("Borhani", "Beverage", "Traditional spiced yogurt drink."), m("Firni", "Dessert", "Creamy rice pudding with pistachio."), m("Rasmalai", "Dessert", "Soft cheese dumplings in sweet milk.")],
  },
  {
    name: "Classic Wedding Banquet", category: "Wedding Catering", price: 850, min: 100, images: [photos.plated, photos.wedding],
    description: "A balanced banquet menu with polao, two curries and dessert, ideal for medium-sized wedding receptions.",
    info: "Includes service staff and disposable-free plates and cutlery.",
    menu: [m("Special Polao", "Main Course", "Aromatic rice cooked in ghee."), m("Chicken Korma", "Main Course", "Classic creamy chicken curry."), m("Beef Bhuna", "Main Course", "Dry-style beef cooked with onions and spices."), m("Green Salad", "Side Dish", "Cucumber, tomato and onion salad."), m("Soft Drink", "Beverage", "Chilled soft drinks."), m("Jorda", "Dessert", "Sweet saffron rice.")],
  },
  {
    name: "Corporate Lunch Box Deluxe", category: "Corporate Catering", price: 450, min: 30, images: [photos.plated],
    description: "Neatly packed individual lunch boxes for office meetings and training days, delivered on time.",
    info: "Delivery inside Dhaka city is included.",
    menu: [m("Chicken Biryani", "Main Course", "Single-portion chicken biryani."), m("Egg Curry", "Side Dish", "Boiled egg in light gravy."), m("Salad Cup", "Side Dish", "Fresh seasonal salad."), m("Mineral Water", "Beverage", "500 ml bottle."), m("Mishti", "Dessert", "One piece of sweet.")],
  },
  {
    name: "Executive Conference Buffet", category: "Corporate Catering", price: 650, min: 50, images: [photos.spread, photos.plated],
    description: "A live buffet with starters, mains and tea service for conferences and company events.",
    info: "Includes tea and coffee station for 3 hours.",
    menu: [m("Chicken Samosa", "Appetizer", "Crispy pastry with spiced chicken."), m("Vegetable Spring Roll", "Appetizer", "Golden rolls with dipping sauce."), m("Beef Tehari", "Main Course", "Spiced rice with tender beef."), m("Grilled Fish Fillet", "Main Course", "Lightly seasoned grilled fish."), m("Fruit Platter", "Dessert", "Cut seasonal fruits."), m("Tea and Coffee", "Beverage", "Hot drinks station.")],
  },
  {
    name: "Birthday Bash Party Pack", category: "Birthday Party Catering", price: 480, min: 30, images: [photos.party, photos.spread],
    description: "A fun party menu with fried chicken, pasta and sweets that guests of every age enjoy.",
    info: "Cake is not included. Balloon table setup is available on request.",
    menu: [m("Fried Chicken", "Appetizer", "Crispy golden chicken pieces."), m("Chicken Pasta", "Main Course", "Creamy pasta with chicken."), m("Fried Rice", "Main Course", "Wok-fried vegetable rice."), m("French Fries", "Side Dish", "Crispy salted fries."), m("Soft Drink", "Beverage", "Chilled soft drinks."), m("Chocolate Pudding", "Dessert", "Smooth chocolate dessert cup.")],
  },
  {
    name: "Kids Birthday Fun Menu", category: "Birthday Party Catering", price: 380, min: 20, images: [photos.party],
    description: "A mild, kid-friendly menu with nuggets, noodles and juice for children's birthday parties.",
    info: "All dishes are mild and low in spice.",
    menu: [m("Chicken Nuggets", "Appetizer", "Crunchy bite-size nuggets."), m("Mini Burger", "Main Course", "Small chicken burgers."), m("Noodles", "Main Course", "Mild vegetable noodles."), m("Fruit Juice", "Beverage", "Mango or orange juice box."), m("Ice Cream Cup", "Dessert", "Vanilla ice cream cup.")],
  },
  {
    name: "Rustic BBQ Garden Party", category: "Outdoor Event Catering", price: 700, min: 40, images: [photos.bbq, photos.table],
    description: "Live grill, skewers and chutneys for garden parties, picnics and rooftop gatherings.",
    info: "Includes a grill chef and charcoal. Tables and tents are not included.",
    menu: [m("Chicken Tikka", "Appetizer", "Charcoal-grilled marinated chicken."), m("Beef Seekh Kebab", "Main Course", "Minced beef skewers."), m("Grilled Prawns", "Main Course", "Garlic-butter grilled prawns."), m("Naan Bread", "Side Dish", "Fresh tandoori naan."), m("Mint Lemonade", "Beverage", "Fresh mint and lemon cooler."), m("Grilled Pineapple", "Dessert", "Caramelised pineapple slices.")],
  },
  {
    name: "Family Gathering Home Feast", category: "Family Gathering Catering", price: 550, min: 15, images: [photos.table, photos.spread],
    description: "Home-style dishes served family style, perfect for iftar, reunions and small celebrations.",
    info: "Served in large dishes to share. Cooking is done on site if you prefer.",
    menu: [m("Chicken Pulao", "Main Course", "Fragrant rice with tender chicken."), m("Mutton Curry", "Main Course", "Slow-cooked home-style mutton."), m("Dal Fry", "Side Dish", "Tempered yellow lentils."), m("Mixed Pickle", "Side Dish", "Tangy homemade pickle."), m("Lassi", "Beverage", "Sweet chilled yogurt drink."), m("Payesh", "Dessert", "Traditional milk and rice dessert.")],
  },
];

async function main() {
  const email = (process.env.DEMO_MANAGER_EMAIL || "").trim().toLowerCase();
  if (!email) throw new Error("Add DEMO_MANAGER_EMAIL to your .env file first");

  await connectDB();

  const user = await usersCollection().findOne({ email });
  if (!user) throw new Error(`No account found for ${email}. Register on the website with this email first`);
  if (user.role === "admin") throw new Error("Choose a normal customer account, not the admin");

  await usersCollection().updateOne({ _id: user._id }, { $set: { role: "manager", isActive: true } });
  const managerId = String(user._id);

  await ManagerProfile.findOneAndUpdate(
    { user: managerId },
    { businessName: "Dhaka Feast Caterers", description: "Family-run caterers serving weddings, offices and parties across Dhaka since 2012.", contactNumber: "01711000000", address: "Dhanmondi, Dhaka", image: photos.plated },
    { upsert: true }
  );

  const categoryIds = {};
  for (const category of categories) {
    const saved = await Category.findOneAndUpdate({ name: category.name }, category, { upsert: true, new: true });
    categoryIds[category.name] = saved._id;
  }

  for (const pkg of packages) {
    await Package.findOneAndUpdate(
      { manager: managerId, name: pkg.name },
      {
        manager: managerId,
        name: pkg.name,
        description: pkg.description,
        category: categoryIds[pkg.category],
        images: pkg.images,
        pricePerPerson: pkg.price,
        minGuests: pkg.min,
        menuItems: pkg.menu,
        additionalInfo: pkg.info,
        isAvailable: true,
        isVisible: true,
        isDeleted: false,
      },
      { upsert: true }
    );
  }

  console.log(`Done. ${categories.length} categories and ${packages.length} packages added. ${email} is now a manager.`);
}

main()
  .catch((error) => {
    console.error("Seed failed:", error.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
