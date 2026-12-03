import mongoose from "mongoose";

const uri = process.env.MONGODB_URI?.trim();
if (!/^mongodb(?:\+srv)?:\/\/[^/?]+\/[^/?#]+/i.test(uri ?? "")) {
  throw new Error("Set MONGODB_URI with an explicit database name.");
}

const apply = process.argv.includes("--apply");
const client = new mongoose.mongo.MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
const filter = { recoveryCodeDigests: { $exists: true } };

try {
  await client.connect();
  const database = client.db();
  console.log((apply ? "Updating " : "Dry run for ") + database.databaseName);
  for (const name of ["guests", "admins"]) {
    const accounts = database.collection(name);
    if (apply) {
      const result = await accounts.updateMany(filter, { $unset: { recoveryCodeDigests: "" } });
      console.log(name + ": removed obsolete fields from " + result.modifiedCount + " accounts.");
    } else {
      const count = await accounts.countDocuments(filter);
      console.log(name + ": " + count + " accounts with obsolete recovery fields.");
    }
  }
} finally {
  await client.close();
}
