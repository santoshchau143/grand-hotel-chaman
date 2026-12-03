import { requireGuest } from "@/lib/guests";
import { createRecoveryCodes, guestRecovery } from "@/lib/account-recovery";
import { api, json } from "@/lib/http";

export const POST = api(async (request) => createRecoveryCodes(guestRecovery, await requireGuest(), await json(request)));
