import { guestRecovery, passwordResetHandlers } from "@/lib/account-recovery";

const handlers = passwordResetHandlers(guestRecovery, "ghc_password_reset", "/api/guest/password-reset");

export const POST = handlers.POST;
export const PATCH = handlers.PATCH;
export const PUT = handlers.PUT;
