import { requestRecoveryContact, staffRecovery, verifyRecoveryContact } from "@/lib/account-recovery";
import { requireAdminAccount } from "@/lib/auth";
import { api, json } from "@/lib/http";

export const POST = api(async (request) => requestRecoveryContact(staffRecovery, await requireAdminAccount(), await json(request), "email"));
export const PATCH = api(async (request) => verifyRecoveryContact(staffRecovery, await requireAdminAccount(), await json(request), "email"));
