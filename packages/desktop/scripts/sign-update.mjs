// Signs release installers for the in-app updater (the release workflow's `sign` job):
//
//   UPDATE_SIGNING_KEY="<Ed25519 private key, PKCS#8 PEM>" node packages/desktop/scripts/sign-update.mjs <version> <file>...
//
// Writes <file>.sig next to each file: the base64 Ed25519 signature of the message in
// src/updater/signature.ts (asset name, version, sha256). Refuses to sign with a key whose public
// half isn't the one pinned in signature.ts, so a wrong secret fails the release instead of
// publishing installers every installed copy would refuse. Plain Node, no dependencies: the job
// that holds the key runs no npm install.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

// Must stay byte for byte the same as signedUpdateMessage in src/updater/signature.ts
// (test/updater-signature.test.ts checks the two agree).
function signedUpdateMessage(assetName, version, sha256) {
  return `my-ai-slaves update v1\nasset: ${assetName}\nversion: ${version.replace(/^v/, "")}\nsha256: ${sha256.toLowerCase()}\n`;
}

/** The public key pinned in the app. SIGN_UPDATE_PUBLIC_KEY replaces it, for the tests only. */
function pinnedPublicKey() {
  if (process.env.SIGN_UPDATE_PUBLIC_KEY) return process.env.SIGN_UPDATE_PUBLIC_KEY;
  const source = fs.readFileSync(path.join(here, "..", "src", "updater", "signature.ts"), "utf8");
  const match = /-----BEGIN PUBLIC KEY-----[\s\S]+?-----END PUBLIC KEY-----/.exec(source);
  if (!match) throw new Error("no pinned public key found in src/updater/signature.ts");
  return match[0];
}

function fail(message) {
  console.error(`sign-update: ${message}`);
  process.exit(1);
}

const [version, ...files] = process.argv.slice(2);
if (!version || files.length === 0) fail("usage: sign-update.mjs <version> <file>...");
if (!process.env.UPDATE_SIGNING_KEY) fail("UPDATE_SIGNING_KEY is not set (the release's signing secret)");

let privateKey;
try {
  privateKey = crypto.createPrivateKey(process.env.UPDATE_SIGNING_KEY);
} catch {
  fail("UPDATE_SIGNING_KEY is not a PEM private key");
}
if (privateKey.asymmetricKeyType !== "ed25519") fail("UPDATE_SIGNING_KEY is not an Ed25519 key");
const derived = crypto.createPublicKey(privateKey).export({ type: "spki", format: "der" });
const pinned = crypto.createPublicKey(pinnedPublicKey()).export({ type: "spki", format: "der" });
if (!derived.equals(pinned)) fail("UPDATE_SIGNING_KEY doesn't match the public key pinned in src/updater/signature.ts");

for (const file of files) {
  const sha256 = crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
  const message = Buffer.from(signedUpdateMessage(path.basename(file), version, sha256), "utf8");
  const signature = crypto.sign(null, message, privateKey);
  // Checked before it's written: what ships is what the app will verify.
  if (!crypto.verify(null, message, pinnedPublicKey(), signature)) fail(`signature of ${file} doesn't verify`);
  fs.writeFileSync(`${file}.sig`, `${signature.toString("base64")}\n`);
  console.log(`signed ${path.basename(file)} (v${version.replace(/^v/, "")}, sha256 ${sha256})`);
}
