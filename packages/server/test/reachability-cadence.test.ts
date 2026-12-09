import { describe, expect, it } from "vitest";
import { checkOnActivation, reachabilityDue } from "../src/services/reachability-cadence";

const MIN = 60_000;
const at = (lastAgoMs: number, active: boolean, anyUnreachable = false) =>
  reachabilityDue({ now: 10 * MIN, lastCheck: 10 * MIN - lastAgoMs, active, anyUnreachable });

describe("reachability cadence", () => {
  it("checks right away the first time", () => {
    expect(reachabilityDue({ now: 0, lastCheck: null, active: false, anyUnreachable: false })).toBe(true);
  });

  it("checks every minute while a window is active (a timer firing a little early still counts)", () => {
    expect(at(MIN, true)).toBe(true);
    expect(at(MIN - 1000, true)).toBe(true);
    expect(at(30_000, true)).toBe(false);
  });

  it("checks only every 5 minutes in the background", () => {
    expect(at(MIN, false)).toBe(false);
    expect(at(4 * MIN, false)).toBe(false);
    expect(at(5 * MIN, false)).toBe(true);
  });

  it("keeps checking every minute in the background while a repo is unreachable", () => {
    expect(at(MIN, false, true)).toBe(true);
  });

  it("checks when a window becomes active only if the last check is over a minute old", () => {
    expect(checkOnActivation(10 * MIN, null)).toBe(true);
    expect(checkOnActivation(10 * MIN, 10 * MIN - 30_000)).toBe(false);
    expect(checkOnActivation(10 * MIN, 8 * MIN)).toBe(true);
  });
});
