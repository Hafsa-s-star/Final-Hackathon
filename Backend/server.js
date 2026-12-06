import "dotenv/config";
import { createServer } from "node:http";
import app from "./src/app.js";
import connectDB from "./src/db/db.js";
import { getJwtSecret } from "./src/middlewares/auth.middleware.js";

export default app;

if (!process.env.VERCEL) {
  const port = Number(process.env.PORT) || 3000;
  const httpServer = createServer(app);

  try {
    getJwtSecret();
    await connectDB();
    httpServer.listen(port, () => {
      console.log(`Sahulat API listening on http://localhost:${port}`);
    });
  } catch (error) {
    console.error("Could not start Sahulat API:", error.message);
    process.exitCode = 1;
  }
}
