import { createRecoveryCodes, staffRecovery } from "@/lib/account-recovery";
import { requireAdminAccount } from "@/lib/auth";
import { api, json } from "@/lib/http";

export const POST = api(async (request) => createRecoveryCodes(staffRecovery, await requireAdminAccount(), await json(request)));
