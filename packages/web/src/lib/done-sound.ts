import type { TaskView } from "@my-ai-slaves/shared";

/** Nothing left to do: no task is pending or running (drafts, interrupted ones and reviews wait for the user). */
export function queueIsDone(tasks: Pick<TaskView, "status">[]): boolean {
  return !tasks.some((t) => t.status === "pending" || t.status === "running");
}

/** The chime: C5, E5, G5, C6, each starting a little after the one before (Hz, seconds). */
const NOTES = [
  { hz: 523.25, at: 0 },
  { hz: 659.25, at: 0.12 },
  { hz: 783.99, at: 0.24 },
  { hz: 1046.5, at: 0.38 },
];
const RING_S = 1.1;
const VOLUME = 0.16;
/** How long the browser gets to start the audio; without a click in the page yet it never does. */
const START_TIMEOUT_MS = 1000;

/**
 * Plays the "queue is done" chime. Silent when the browser doesn't allow sound yet, or when another tab
 * (or another task that ended at the same moment) is already playing it.
 */
export async function playDoneSound(): Promise<void> {
  if (typeof AudioContext === "undefined") return;
  let ctx: AudioContext | null = null;
  try {
    ctx = new AudioContext();
    const audio = ctx;
    await Promise.race([audio.resume(), new Promise((resolve) => setTimeout(resolve, START_TIMEOUT_MS))]);
    if (audio.state !== "running") return;
    await navigator.locks.request("slaves.done-sound", { ifAvailable: true }, async (lock) => {
      if (lock) await chime(audio);
    });
  } catch {
    // No audio device, or audio is blocked: the notification still shows.
  } finally {
    void ctx?.close().catch(() => {});
  }
}

/** Resolves once the last note has faded out. */
function chime(ctx: AudioContext): Promise<void> {
  const start = ctx.currentTime + 0.05;
  let last: OscillatorNode | null = null;
  for (const { hz, at } of NOTES) {
    // A quiet, faster-fading octave on top of the note makes it ring like a bell.
    for (const [ratio, volume, ring] of [[2, VOLUME / 5, RING_S / 2], [1, VOLUME, RING_S]] as const) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = hz * ratio;
      gain.gain.setValueAtTime(0, start + at);
      gain.gain.linearRampToValueAtTime(volume, start + at + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + at + ring);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start + at);
      osc.stop(start + at + ring);
      last = osc;
    }
  }
  return new Promise((resolve) => {
    if (last) last.onended = () => resolve();
    else resolve();
  });
}
