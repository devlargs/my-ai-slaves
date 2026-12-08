import { otherName } from "@/components/active-machine-lock/active-machine-lock.utils";
import { CatchUpOverlay } from "@/components/active-machine-lock/catch-up-overlay";
import { LockOverlay } from "@/components/active-machine-lock/lock-overlay";
import { ReadOnlyBar } from "@/components/active-machine-lock/read-only-bar";
import { TakeOverButton } from "@/components/active-machine-lock/take-over-button";
import { useActiveMachineLock } from "@/components/active-machine-lock/use-active-machine-lock";

// One active machine at a time (cloud sync). While another machine is the active one, this covers
// every page: the server refuses changes and starts nothing new here. The pages stay mounted under it,
// so an unsaved edit in an open form is still there after Take over here. Signed out: never shown.

export function ActiveMachineLock() {
  const m = useActiveMachineLock();
  const { cloud, lock, locked, catchingUp } = m;

  if (cloud && catchingUp) return <CatchUpOverlay name={otherName(catchingUp, cloud)} fullName={catchingUp.name} />;
  if (!cloud || !lock || !locked) return null;
  const name = otherName(lock.active, cloud);

  const takeOverButton = <TakeOverButton lock={lock} busy={m.busy} onClick={m.takeOver} />;

  if (m.watching) return <ReadOnlyBar name={name} onBack={() => m.setWatching(false)} takeOver={takeOverButton} />;

  return (
    <LockOverlay
      lock={lock}
      name={name}
      confirming={m.confirming}
      busy={m.busy}
      error={m.error}
      takeOver={takeOverButton}
      onWatch={m.watch}
      onCancel={() => m.setConfirming(false)}
      onSignOut={() => void m.call("sign-out")}
    />
  );
}
