import { localMachineName } from "@my-ai-slaves/shared";

// The browser runs on the same machine as the server (127.0.0.1 only), so its platform is the machine's.
function browserPlatform(): string {
  if (typeof navigator === "undefined") return "";
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  return nav.userAgentData?.platform || nav.platform || nav.userAgent || "";
}

/** "Mac", "PC" or "computer". */
export const MACHINE = localMachineName(browserPlatform());
/** "This Mac" / "This PC" / "This computer". */
export const THIS_MACHINE = `This ${MACHINE}`;
/** "this Mac" / "this PC" / "this computer". */
export const thisMachine = `this ${MACHINE}`;
