import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { resolveUpdate, signatureAssetUrl } from "../src/main/services/updater/release";
import {
  signUpdate,
  signedUpdateMessage,
  UPDATE_SIGNING_PUBLIC_KEY,
  UPDATE_SIGNING_PUBLIC_KEYS,
  verifyUpdateSignature,
} from "../src/main/services/updater/signature";

const SIGN_SCRIPT = path.join(__dirname, "..", "scripts", "sign-update.mjs");
const API = "https://api.github.com/repos/devlargs/my-ai-slaves/releases/assets";

function keyPair() {
  const { privateKey, publicKey } = crypto.generateKeyPairSync("ed25519");
  return {
    privateKey: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
    publicKey: publicKey.export({ type: "spki", format: "pem" }).toString(),
  };
}

const sha = (bytes: string) => crypto.createHash("sha256").update(bytes).digest("hex");

// The project's key in these tests: the real private key only exists in the release secret.
const project = keyPair();
const attacker = keyPair();
const genuine = { assetName: "My-AI-Slaves-arm64.dmg", version: "0.2.0", sha256: sha("the real installer") };

describe("update signature", () => {
  it("pins a real Ed25519 public key", () => {
    expect(crypto.createPublicKey(UPDATE_SIGNING_PUBLIC_KEY).asymmetricKeyType).toBe("ed25519");
    for (const key of UPDATE_SIGNING_PUBLIC_KEYS) expect(crypto.createPublicKey(key).asymmetricKeyType).toBe("ed25519");
    expect(UPDATE_SIGNING_PUBLIC_KEYS[0]).toBe(UPDATE_SIGNING_PUBLIC_KEY);
  });

  it("accepts a signature by any one of several pinned keys", () => {
    const other = keyPair();
    const keys = [other.publicKey, project.publicKey];
    expect(verifyUpdateSignature(genuine, signUpdate(genuine, project.privateKey), keys)).toBe(true);
    expect(verifyUpdateSignature(genuine, signUpdate(genuine, other.privateKey), keys)).toBe(true);
    expect(verifyUpdateSignature(genuine, signUpdate(genuine, attacker.privateKey), keys)).toBe(false);
  });

  it("accepts the release CI signed with the pinned key", () => {
    expect(verifyUpdateSignature(genuine, signUpdate(genuine, project.privateKey), project.publicKey)).toBe(true);
  });

  it("refuses an asset replaced without the signing key, even with a matching GitHub digest", () => {
    // The attacker uploads other bytes: GitHub's digest (and so the sha256 the app downloads
    // against) becomes theirs, but the signature still covers the original sha256.
    const replaced = { ...genuine, sha256: sha("a malicious installer") };
    expect(verifyUpdateSignature(replaced, signUpdate(genuine, project.privateKey), project.publicKey)).toBe(false);
    // Or they sign it themselves, with a key that isn't pinned.
    expect(verifyUpdateSignature(replaced, signUpdate(replaced, attacker.privateKey), project.publicKey)).toBe(false);
  });

  it("refuses everything signed by any key but the pinned one", () => {
    expect(verifyUpdateSignature(genuine, signUpdate(genuine, project.privateKey))).toBe(false);
  });

  it("refuses a genuine installer passed off as another version or platform", () => {
    const signature = signUpdate(genuine, project.privateKey);
    expect(verifyUpdateSignature({ ...genuine, version: "9.9.9" }, signature, project.publicKey)).toBe(false);
    expect(verifyUpdateSignature({ ...genuine, assetName: "My-AI-Slaves-Setup.exe" }, signature, project.publicKey)).toBe(false);
  });

  it("refuses a malformed or missing signature without throwing", () => {
    for (const bad of ["", "not base64", "A".repeat(88), signUpdate(genuine, project.privateKey).slice(4)]) {
      expect(verifyUpdateSignature(genuine, bad, project.publicKey)).toBe(false);
    }
    expect(verifyUpdateSignature(genuine, signUpdate(genuine, project.privateKey), "not a key")).toBe(false);
  });

  it("signs the asset name, the version without its v, and the lowercase sha256", () => {
    expect(signedUpdateMessage("x.dmg", "v1.2.3", "AB".repeat(32))).toBe(
      `my-ai-slaves update v1\nasset: x.dmg\nversion: 1.2.3\nsha256: ${"ab".repeat(32)}\n`,
    );
  });
});

describe("the release's .sig asset", () => {
  const dmg = { name: "My-AI-Slaves-arm64.dmg", url: `${API}/3`, digest: `sha256:${genuine.sha256}` };
  const dmgSig = { name: "My-AI-Slaves-arm64.dmg.sig", url: `${API}/5` };

  it("is found next to the installer and carried on the update", () => {
    expect(resolveUpdate({ tag_name: "v0.2.0", assets: [dmg, dmgSig] }, "0.1.0", "darwin", "arm64")).toEqual({
      version: "0.2.0",
      assetName: dmg.name,
      url: dmg.url,
      sha256: genuine.sha256,
      signatureUrl: dmgSig.url,
    });
  });

  it("is missing (so the update is manual only) when the release has none, or it isn't this repo's", () => {
    expect(resolveUpdate({ tag_name: "v0.2.0", assets: [dmg] }, "0.1.0", "darwin", "arm64")?.signatureUrl).toBeNull();
    const elsewhere = { ...dmgSig, url: "https://example.com/My-AI-Slaves-arm64.dmg.sig" };
    expect(signatureAssetUrl([dmg, elsewhere], dmg.name)).toBeNull();
    expect(signatureAssetUrl("nope", dmg.name)).toBeNull();
  });

  it("is never picked as the installer itself", () => {
    expect(resolveUpdate({ tag_name: "v0.2.0", assets: [dmgSig] }, "0.1.0", "darwin", "arm64")).toBeNull();
  });
});

describe("sign-update.mjs (the release workflow's signer)", () => {
  let dir: string | null = null;
  afterEach(() => {
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
    dir = null;
  });

  const run = (env: Record<string, string>, args: string[]) =>
    spawnSync(process.execPath, [SIGN_SCRIPT, ...args], {
      env: { PATH: process.env.PATH ?? "", ...env },
      encoding: "utf8",
      windowsHide: true,
    });

  it("writes a .sig the app's check accepts", () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "sign-update-"));
    const file = path.join(dir, "My-AI-Slaves-Setup.exe");
    fs.writeFileSync(file, "installer bytes");
    const result = run({ UPDATE_SIGNING_KEY: project.privateKey, SIGN_UPDATE_PUBLIC_KEY: project.publicKey }, ["v0.3.1", file]);
    expect(result.status, result.stderr).toBe(0);
    const signature = fs.readFileSync(`${file}.sig`, "utf8");
    const update = { assetName: "My-AI-Slaves-Setup.exe", version: "0.3.1", sha256: sha("installer bytes") };
    expect(verifyUpdateSignature(update, signature, project.publicKey)).toBe(true);
  });

  it("refuses a key that isn't the one pinned in the app, and a missing key", () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "sign-update-"));
    const file = path.join(dir, "My-AI-Slaves-x64.dmg");
    fs.writeFileSync(file, "dmg");
    const wrong = run({ UPDATE_SIGNING_KEY: attacker.privateKey }, ["0.3.1", file]);
    expect(wrong.status).not.toBe(0);
    expect(wrong.stderr).toContain("doesn't match a public key pinned");
    // It names the public half of the key it was given (never the private key) so the secret can be told apart.
    const attackerPublic = crypto.createPublicKey(attacker.privateKey).export({ type: "spki", format: "der" }).toString("base64");
    expect(wrong.stderr).toContain(attackerPublic);
    expect(wrong.stderr).not.toContain("PRIVATE KEY");
    expect(run({}, ["0.3.1", file]).status).not.toBe(0);
    expect(fs.existsSync(`${file}.sig`)).toBe(false);
  });
});
