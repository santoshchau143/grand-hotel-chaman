import { pathToFileURL } from "node:url";
import mongoose from "mongoose";
import {
  enforcesGuestPhone, guestCollection, guestEmailIndex, guestPhoneIndex, guestPhoneValidator,
  isSingleFieldIndex, isUniqueGuestPhoneIndex,
} from "../src/lib/guest-constraints.js";
import { normalizeGuestPhone } from "../src/lib/guest-phone.js";

const optionalEmailFilter = { email: { $type: "string" } };
const guestIndexes = [
  [{ "passwordReset.requestId": 1 }, { sparse: true }],
  [{ recoveryPhone: 1 }, { sparse: true }],
  [{ recoveryPhoneClaim: 1 }, { unique: true, sparse: true }],
];

function optionalGuestEmail(validator) {
  const adjusted = { ...validator };
  if (Array.isArray(adjusted.$and)) adjusted.$and = adjusted.$and.map(optionalGuestEmail);
  if (adjusted.$jsonSchema) {
    const schema = adjusted.$jsonSchema = { ...adjusted.$jsonSchema };
    if (schema.required?.includes("email")) {
      schema.required = schema.required.filter((name) => name !== "email");
      if (!schema.required.length) delete schema.required;
    }
    if (schema.properties?.phone?.pattern === "^[6-9]\\d{9}$") {
      schema.properties = { ...schema.properties, phone: { ...schema.properties.phone } };
      delete schema.properties.phone.pattern;
    }
  }
  return adjusted;
}

function validOptionalEmailIndex(index) {
  return index.unique === true && isSingleFieldIndex(index, "email")
    && JSON.stringify(index.partialFilterExpression) === JSON.stringify(optionalEmailFilter);
}

function guestValidator(existing) {
  const adjusted = optionalGuestEmail(existing ?? {});
  if (enforcesGuestPhone(adjusted)) return adjusted;
  return Object.keys(adjusted).length ? { $and: [adjusted, guestPhoneValidator] } : guestPhoneValidator;
}

function canonicalPhoneExpression() {
  const digits = [..." ()\t-"].reduce((input, find) => ({ $replaceAll: { input, find, replacement: "" } }), "$phone");
  return {
    $let: { vars: { digits }, in: { $concat: ["+91", { $substrBytes: ["$$digits", { $subtract: [{ $strLenBytes: "$$digits" }, 10] }, 10] }] } },
  };
}

export async function migrateGuestPhones(db, { apply = false } = {}) {
  const metadata = await db.listCollections({ name: guestCollection }).next();
  if (!metadata || metadata.type !== "collection") throw new Error("Expected an existing guests collection in the selected database.");
  const guests = db.collection(guestCollection);
  const indexes = await guests.indexes();
  const validator = guestValidator(metadata.options?.validator);
  const emailIndexes = indexes.filter((index) => isSingleFieldIndex(index, "email") && index.unique);
  const denseEmail = emailIndexes.filter((index) => !index.sparse && !index.partialFilterExpression);
  const emailIndexUnsupported = emailIndexes.some((index) => index.collation
    || (index.partialFilterExpression && !validOptionalEmailIndex(index)))
    || indexes.some((index) => index.unique && Object.hasOwn(index.key, "email") && !isSingleFieldIndex(index, "email"));
  const legacyPhone = indexes.filter((index) => isSingleFieldIndex(index, "phone") && index.unique && index.sparse);
  const report = {
    database: db.databaseName, collection: guestCollection, mode: apply ? "apply" : "dry-run",
    records: 0, canonical: 0, toNormalize: 0, missingPhone: 0, nullPhone: 0, emptyPhone: 0, invalidPhone: 0,
    duplicatePhoneGroups: 0, duplicatePhoneAccounts: 0, duplicateEmailGroups: 0,
    retainedEmailValues: 0, verifiedPhones: 0, mismatchedRecoveryPhones: 0, existingValidatorConflicts: 0,
    existingValidation: { level: metadata.options?.validationLevel ?? "strict", action: metadata.options?.validationAction ?? "error",
      present: Boolean(Object.keys(metadata.options?.validator ?? {}).length) },
    indexes: indexes.map(({ name, key, unique, sparse, partialFilterExpression }) => ({
      name, fields: Object.keys(key), unique: Boolean(unique), sparse: Boolean(sparse), partial: Boolean(partialFilterExpression),
    })),
    blockers: [],
  };
  const phoneCounts = new Map();
  const emailCounts = new Map();
  for await (const record of guests.find({}, { projection: { phone: 1, email: 1, recoveryPhone: 1 } })) {
    report.records++;
    if (record.email !== undefined) report.retainedEmailValues++;
    if (typeof record.email === "string") emailCounts.set(record.email, (emailCounts.get(record.email) ?? 0) + 1);
    const phone = normalizeGuestPhone(record.phone);
    if (record.phone === undefined) report.missingPhone++;
    else if (record.phone === null) report.nullPhone++;
    else if (typeof record.phone === "string" && !record.phone.trim()) report.emptyPhone++;
    else if (!phone) report.invalidPhone++;
    else {
      phoneCounts.set(phone, (phoneCounts.get(phone) ?? 0) + 1);
      if (phone === record.phone) report.canonical++;
      else report.toNormalize++;
      if (record.recoveryPhone === phone) report.verifiedPhones++;
    }
    if (record.recoveryPhone && record.recoveryPhone !== phone) report.mismatchedRecoveryPhones++;
  }
  for (const count of phoneCounts.values()) {
    if (count > 1) {
      report.duplicatePhoneGroups++;
      report.duplicatePhoneAccounts += count;
    }
  }
  report.duplicateEmailGroups = [...emailCounts.values()].filter((count) => count > 1).length;
  if (report.missingPhone || report.nullPhone || report.emptyPhone || report.invalidPhone || report.duplicatePhoneGroups) {
    report.blockers.push("Resolve missing, invalid or duplicate mobile numbers before applying.");
  } else if (report.records) {
    const [conflicts] = await guests.aggregate([
      { $set: { phone: canonicalPhoneExpression() } },
      { $match: { $nor: [validator] } },
      { $count: "total" },
    ]).toArray();
    report.existingValidatorConflicts = conflicts?.total ?? 0;
    if (report.existingValidatorConflicts) report.blockers.push("Review incompatible collection validation rules.");
  }
  if (emailIndexUnsupported || report.duplicateEmailGroups) report.blockers.push("Review legacy email index compatibility.");
  if (indexes.some((index) => index.name === guestPhoneIndex && !isUniqueGuestPhoneIndex(index))) {
    report.blockers.push("The canonical phone index name is already in use by an incompatible index.");
  }
  if (indexes.some((index) => index.name === guestEmailIndex && !validOptionalEmailIndex(index))) {
    report.blockers.push("The optional email index name is already in use by an incompatible index.");
  }
  if (!apply || report.blockers.length) return report;

  if (!indexes.some(isUniqueGuestPhoneIndex)) {
    await guests.createIndex({ phone: 1 }, { name: guestPhoneIndex, unique: true });
  }
  if (!emailIndexes.some(validOptionalEmailIndex)) {
    await guests.createIndex({ email: 1 }, { name: guestEmailIndex, unique: true, partialFilterExpression: optionalEmailFilter });
  }
  await db.command({ collMod: guestCollection, validator, validationLevel: "strict", validationAction: "error" });
  for await (const { _id, phone } of guests.find({ $nor: [guestPhoneValidator] }, { projection: { phone: 1 } })) {
    const normalized = normalizeGuestPhone(phone);
    if (!normalized) throw new Error("Guest data changed after the audit. Keep writes paused and repeat the audit.");
    const result = await guests.updateOne({ _id, phone }, { $set: { phone: normalized } });
    if (result.matchedCount !== 1) throw new Error("Guest data changed after the audit. Keep writes paused and repeat the audit.");
  }
  if (await guests.countDocuments({ $nor: [validator] })) throw new Error("Guest validation failed after normalization.");
  for (const index of [...legacyPhone, ...denseEmail]) await guests.dropIndex(index.name);
  for (const [key, options] of guestIndexes) {
    if (!indexes.some((index) => JSON.stringify(index.key) === JSON.stringify(key))) await guests.createIndex(key, options);
  }
  const finalIndexes = await guests.indexes();
  const finalOptions = (await db.listCollections({ name: guestCollection }).next()).options;
  report.verified = {
    uniquePhoneIndex: finalIndexes.some(isUniqueGuestPhoneIndex),
    strictPhoneValidation: enforcesGuestPhone(finalOptions.validator)
      && finalOptions.validationLevel === "strict" && finalOptions.validationAction === "error",
    optionalEmailIndex: finalIndexes.some(validOptionalEmailIndex)
      && !finalIndexes.some((index) => isSingleFieldIndex(index, "email") && index.unique && !index.sparse && !index.partialFilterExpression),
  };
  if (Object.values(report.verified).some((verified) => !verified)) throw new Error("Guest collection constraints failed verification.");
  return report;
}

async function main() {
  const { parseArgs } = await import("node:util");
  const { values } = parseArgs({ options: {
    database: { type: "string" }, apply: { type: "boolean" }, "confirm-db": { type: "string" },
    "allow-remote": { type: "boolean" }, "create-local": { type: "boolean" },
  } });
  const uri = process.env.GUEST_MIGRATION_URI;
  if (!uri) throw new Error("Set GUEST_MIGRATION_URI explicitly.");
  const database = values.database;
  if (!database || !/^[\w-]+$/.test(database) || ["admin", "config", "local", "test"].includes(database)) {
    throw new Error("Supply an explicit application database with --database.");
  }
  const local = /^mongodb:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?\//.test(uri);
  if (values.apply && (values["confirm-db"] !== database || (!local && !values["allow-remote"]))) {
    throw new Error("Apply requires --confirm-db matching --database, and --allow-remote for a remote target.");
  }
  if (values["create-local"] && (!values.apply || !local)) throw new Error("--create-local requires an explicit local apply.");
  const client = new mongoose.mongo.MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
  try {
    await client.connect();
    if (client.db().databaseName !== database) throw new Error("The URI database and --database must match.");
    const db = client.db(database);
    if (values["create-local"] && !await db.listCollections({ name: guestCollection }).next()) {
      await db.createCollection(guestCollection);
    }
    const report = await migrateGuestPhones(db, { apply: values.apply });
    console.log(JSON.stringify(report, null, 2));
    if (report.blockers.length) process.exitCode = 2;
  } finally {
    await client.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    // Driver errors can contain identifiers, validation values or connection details.
    console.error(error.name === "Error" ? error.message : "Migration failed (" + (error.codeName ?? error.name) + ").");
    process.exitCode = 1;
  });
}
