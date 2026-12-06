import mongoose from "mongoose";

let connectionPromise;

async function connectDB() {
  if (mongoose.connection.readyState === 1) return;
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error("MONGODB_URI is not set. Add it to Backend/.env.");
  }

  if (!connectionPromise) {
    connectionPromise = mongoose.connect(uri)
      .then(() => console.log("Connected to MongoDB"))
      .finally(() => { connectionPromise = null; });
  }
  await connectionPromise;
}

export default connectDB;
