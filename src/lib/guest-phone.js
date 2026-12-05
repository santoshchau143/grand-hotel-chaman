export const guestPhonePattern = /^\+91[6-9]\d{9}$/;
export const guestPhoneMaxLength = 32;

export function normalizeGuestPhone(value) {
  if (typeof value !== "string" || value.length > guestPhoneMaxLength) return null;
  const number = /^(?:\+?91)?([6-9]\d{9})$/.exec(value.replace(/[ ()\t-]/g, ""))?.[1];
  return number ? "+91" + number : null;
}
