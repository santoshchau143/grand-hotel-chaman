import { api, json } from "@/lib/http";
import { requireGuest } from "@/lib/guests";
import { guestRecovery, requestRecoveryContact, verifyRecoveryContact } from "@/lib/account-recovery";

export const POST = api(async (request) => requestRecoveryContact(guestRecovery, await requireGuest(), await json(request), "sms"));
export const PATCH = api(async (request) => verifyRecoveryContact(guestRecovery, await requireGuest(), await json(request), "sms"));
