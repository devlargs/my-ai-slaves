import type { LoginStatus } from "@my-ai-slaves/shared";

/** The states a login ends in. */
export const FINAL: ReadonlySet<LoginStatus> = new Set<LoginStatus>(["success", "failed", "cancelled"]);

export type StepIconKind = "spin" | "ok" | "fail";
