import { guestPhonePattern } from "./guest-phone.js";

export const guestCollection = "guests";
export const guestPhoneIndex = "guest_phone_unique";
export const guestEmailIndex = "guest_legacy_email_unique";
const phoneBsonPattern = guestPhonePattern.source.replace(/\$$/, "\\z");
export const guestPhoneValidator = {
  $jsonSchema: {
    bsonType: "object",
    required: ["phone"],
    properties: { phone: { bsonType: "string", pattern: phoneBsonPattern } },
  },
};

export function isSingleFieldIndex(index, field) {
  const keys = Object.keys(index.key);
  return keys.length === 1 && keys[0] === field && [1, -1].includes(index.key[field]);
}

export function isUniqueGuestPhoneIndex(index) {
  return isSingleFieldIndex(index, "phone") && index.unique === true && !index.sparse
    && !index.partialFilterExpression && !index.prepareUnique;
}

export function enforcesGuestPhone(validator) {
  const schema = validator?.$jsonSchema;
  const phone = schema?.properties?.phone;
  return Boolean(
    (schema?.required?.includes("phone") && phone?.bsonType === "string" && phone.pattern === phoneBsonPattern)
    || validator?.$and?.some(enforcesGuestPhone),
  );
}
