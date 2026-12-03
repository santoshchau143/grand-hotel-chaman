import { passwordResetHandlers, staffRecovery } from "@/lib/account-recovery";

const handlers = passwordResetHandlers(staffRecovery, "ghc_staff_password_reset", "/api/admin/password-reset");

export const POST = handlers.POST;
export const PATCH = handlers.PATCH;
export const PUT = handlers.PUT;
