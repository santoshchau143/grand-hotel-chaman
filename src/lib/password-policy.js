export const passwordMinLength = 12;
export const passwordMaxBytes = 72;
export const passwordHint = "Use at least 12 characters and no more than 72 bytes, without spaces at either end.";

export function passwordIssue(password) {
  if (typeof password !== "string" || Array.from(password).length < passwordMinLength
    || new TextEncoder().encode(password).length > passwordMaxBytes || password !== password.trim()) {
    return passwordHint;
  }
  if (/^(.)\1+$/su.test(password)) return "Choose a password with more than one distinct character.";
  return "";
}
