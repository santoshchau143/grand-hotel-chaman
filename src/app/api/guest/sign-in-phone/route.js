import { requestGuestPhoneChange, verifyGuestPhoneChange } from "@/lib/account-recovery";
import { requireGuest, requireGuestPhoneConstraints } from "@/lib/guests";
import { api, json } from "@/lib/http";

export const POST = api(async (request) => {
  const guest = await requireGuest();
  const input = await json(request);
  await requireGuestPhoneConstraints();
  return requestGuestPhoneChange(guest, input);
});

export const PATCH = api(async (request) => {
  const guest = await requireGuest();
  const input = await json(request);
  await requireGuestPhoneConstraints();
  return verifyGuestPhoneChange(guest, input);
});
