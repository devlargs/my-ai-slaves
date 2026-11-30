import { describe, expect, it } from "vitest";
import type { SessionStorage } from "../src/services/cloud/cloud-store";
import { filePersistence } from "../src/services/cloud/firebase-store";
import { legacySessionValue, stableSessionKey } from "../src/services/cloud/session-keys";

const KEY = "firebase:authUser:AIzaTestKey";
const perApp = (uuid: string) => `${KEY}:my-ai-slaves-${uuid}`;
const STABLE = `${KEY}:my-ai-slaves`;
const user = (uid: string, expirationTime: number) => ({ uid, stsTokenManager: { refreshToken: `r-${uid}`, expirationTime } });

function memoryStorage(entries: Record<string, unknown> = {}): SessionStorage & { data: Record<string, unknown> } {
  return {
    data: entries,
    get: async (k) => entries[k] ?? null,
    set: async (k, v) => {
      entries[k] = v;
    },
    remove: async (k) => {
      delete entries[k];
    },
    entries: async () => ({ ...entries }),
  };
}

type Instance = {
  _set(k: string, v: unknown): Promise<void>;
  _get(k: string): Promise<unknown>;
  _remove(k: string): Promise<void>;
};
const persistence = (s: SessionStorage) => new (filePersistence(s) as unknown as new () => Instance)();

describe("cloud session keys", () => {
  it("drops the per-app name from Firebase's keys", () => {
    expect(stableSessionKey(perApp("3c98f5aa-adf2-4f7f-a07d-60203a914277"))).toBe(STABLE);
    expect(stableSessionKey(STABLE)).toBe(STABLE);
    expect(stableSessionKey("firebase:authUser:k:other-app")).toBe("firebase:authUser:k:other-app");
  });

  it("picks the most recently refreshed login an older build saved", () => {
    const entries = { [perApp("aaaa")]: user("old", 1), [perApp("bbbb")]: user("new", 5), [perApp("cccc")]: user("mid", 3) };
    expect(legacySessionValue(STABLE, entries)).toEqual(user("new", 5));
    expect(legacySessionValue(STABLE, {})).toBeNull();
    expect(legacySessionValue(STABLE, { "firebase:authUser:otherKey:my-ai-slaves-aaaa": user("x", 9) })).toBeNull();
  });

  it("finds the login again after a restart, when the app gets a new name", async () => {
    const storage = memoryStorage();
    await persistence(storage)._set(perApp("1111"), user("me", 10));
    // Next start (or an update): a new Firebase app with another name.
    expect(await persistence(storage)._get(perApp("2222"))).toEqual(user("me", 10));
    expect(Object.keys(storage.data)).toEqual([STABLE]);
  });

  it("keeps a login saved by an older build and moves it to the stable key on the next save", async () => {
    const storage = memoryStorage({ [perApp("aaaa")]: user("me", 1), [perApp("bbbb")]: user("me", 7) });
    const p = persistence(storage);
    expect(await p._get(perApp("cccc"))).toEqual(user("me", 7));
    await p._set(perApp("cccc"), user("me", 8));
    expect(storage.data).toEqual({ [STABLE]: user("me", 8) });
  });

  it("signing out removes the login under every key", async () => {
    const storage = memoryStorage({ [perApp("aaaa")]: user("me", 1), [STABLE]: user("me", 2), other: 1 });
    await persistence(storage)._remove(perApp("dddd"));
    expect(storage.data).toEqual({ other: 1 });
  });
});
