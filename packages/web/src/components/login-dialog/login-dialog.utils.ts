import type { LoginState, LoginStatus } from "@my-ai-slaves/shared";
import { FINAL } from "@/components/login-dialog/login-dialog.types";

/** Whether the login has ended (logged in, failed or cancelled). */
export function isFinal(status: LoginStatus): boolean {
  return FINAL.has(status);
}

/** Where the login is: the server's state, or failed when it couldn't even start, or starting. */
export function flowStatus(login: LoginState | null, startError: string | null): LoginStatus {
  return login?.status ?? (startError ? "failed" : "starting");
}

/** The sign-in page rejected the pasted code. */
export function codeRejected(message: string | null | undefined): boolean {
  return message?.includes("didn't work") ?? false;
}

/** Why the login couldn't start. */
export function startErrorText(error: unknown): string {
  return error instanceof Error ? error.message : "The login couldn't start.";
}

/** The failed / cancelled step's text: the server's message, why it couldn't start, or a plain fallback. */
export function endedText(login: LoginState | null, startError: string | null, status: LoginStatus): string {
  return login?.message ?? startError ?? (status === "failed" ? "Login failed." : "Login cancelled.");
}

/** The dialog's close button: Done once logged in, Close after it ended, Cancel while it runs. */
export function closeLabel(status: LoginStatus): string {
  return status === "success" ? "Done" : isFinal(status) ? "Close" : "Cancel";
}
