import { guestRecovery, requestRecoveryContact, verifyRecoveryContact } from "@/lib/account-recovery";
import { requireGuest } from "@/lib/guests";
import { api, json } from "@/lib/http";

export const POST = api(async (request) => requestRecoveryContact(guestRecovery, await requireGuest(), await json(request), "email"));
export const PATCH = api(async (request) => verifyRecoveryContact(guestRecovery, await requireGuest(), await json(request), "email"));
