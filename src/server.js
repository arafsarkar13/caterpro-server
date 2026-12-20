// Local development entry point (Vercel uses api/index.js instead).
import app from "./app.js";

const port = process.env.PORT || 5000;

app.listen(port, () => {
  console.log(`CaterPro API running on http://localhost:${port}`);
});
