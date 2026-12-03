import { requestRecoveryPhone, staffRecovery, verifyRecoveryPhone } from "@/lib/account-recovery";
import { requireAdminAccount } from "@/lib/auth";
import { api, json } from "@/lib/http";

export const POST = api(async (request) => requestRecoveryPhone(staffRecovery, await requireAdminAccount(), await json(request)));
export const PATCH = api(async (request) => verifyRecoveryPhone(staffRecovery, await requireAdminAccount(), await json(request)));
