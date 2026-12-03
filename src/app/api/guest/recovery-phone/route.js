import { api, json } from "@/lib/http";
import { requireGuest } from "@/lib/guests";
import { guestRecovery, requestRecoveryPhone, verifyRecoveryPhone } from "@/lib/account-recovery";

export const POST = api(async (request) => requestRecoveryPhone(guestRecovery, await requireGuest(), await json(request)));
export const PATCH = api(async (request) => verifyRecoveryPhone(guestRecovery, await requireGuest(), await json(request)));
