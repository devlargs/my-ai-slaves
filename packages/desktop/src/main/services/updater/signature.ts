import crypto from "node:crypto";

// The update signature: what proves a release asset was built by this project's CI, not just
// that it matches the sha256 GitHub lists for it. GitHub computes that digest from whatever was
// uploaded, so anyone who can replace an asset controls both the bytes and the digest. The
// release workflow's `sign` job (scripts/sign-update.mjs, the private key only in the
// UPDATE_SIGNING_KEY secret, in a job that holds no write token) signs every installer, and the
// app installs one only when that signature verifies against the public key pinned below.
// Pure (test/updater-signature.test.ts).

/**
 * The Ed25519 public keys an update may be signed with (any one of them). Removing a key means the
 * copies already installed refuse every later update signed with it (they only trust the keys they
 * shipped with): only for a leaked key, with a release signed by a key they still trust that ships
 * the new list. The first is the original key every installed copy trusts; the second was pinned
 * once (v0.1.91's commit) and is kept so a release signed with either still verifies.
 */
export const UPDATE_SIGNING_PUBLIC_KEYS: readonly string[] = [
  `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAW+pa2j9ySzx5WmS/coHIE+Y5uS3h9KC9iaiS53pgeo8=
-----END PUBLIC KEY-----
`,
  `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAD/mru3WVtnTmTdKOTYBDr8yE02wzEyeKki9MV+1IOdw=
-----END PUBLIC KEY-----
`,
];

/** The original pinned key (the first of UPDATE_SIGNING_PUBLIC_KEYS). */
export const UPDATE_SIGNING_PUBLIC_KEY = UPDATE_SIGNING_PUBLIC_KEYS[0] as string;

/** The signature of release asset `x` is the asset `x.sig`: the base64 Ed25519 signature. */
export const SIGNATURE_SUFFIX = ".sig";

/** Longest `.sig` the app reads (a base64 Ed25519 signature is 88 characters). */
export const MAX_SIGNATURE_BYTES = 1024;

/**
 * The exact text that is signed: the asset's name, the release version and the installer's
 * sha256. Binding the name and version too means a genuine signed installer can't be passed off
 * as another platform's build or as a newer (or older) release than it is.
 */
export function signedUpdateMessage(
  assetName: string,
  version: string,
  sha256: string,
): string {
  return `my-ai-slaves update v1\nasset: ${assetName}\nversion: ${version.replace(/^v/, "")}\nsha256: ${sha256.toLowerCase()}\n`;
}

export interface SignedUpdate {
  assetName: string;
  version: string;
  sha256: string;
}

/**
 * True only when `signature` (a `.sig` file's text) is a valid Ed25519 signature, by
 * `publicKeys` (one PEM or several: any of them), of this asset name, version and sha256.
 * Anything malformed is false, never thrown.
 */
export function verifyUpdateSignature(
  update: SignedUpdate,
  signature: string,
  publicKeys: string | readonly string[] = UPDATE_SIGNING_PUBLIC_KEYS,
): boolean {
  const text = signature.trim();
  if (!/^[A-Za-z0-9+/]{86}==$/.test(text)) return false;
  const keys = typeof publicKeys === "string" ? [publicKeys] : publicKeys;
  return keys.some((key) => verifyWith(update, text, key));
}

function verifyWith(update: SignedUpdate, text: string, publicKeyPem: string): boolean {
  try {
    const key = crypto.createPublicKey(publicKeyPem);
    if (key.asymmetricKeyType !== "ed25519") return false;
    const message = Buffer.from(
      signedUpdateMessage(update.assetName, update.version, update.sha256),
      "utf8",
    );
    return crypto.verify(null, message, key, Buffer.from(text, "base64"));
  } catch {
    return false;
  }
}

/** Signs an update (the release workflow and the tests; the app never holds a private key). */
export function signUpdate(
  update: SignedUpdate,
  privateKeyPem: string,
): string {
  const message = Buffer.from(
    signedUpdateMessage(update.assetName, update.version, update.sha256),
    "utf8",
  );
  return crypto
    .sign(null, message, crypto.createPrivateKey(privateKeyPem))
    .toString("base64");
}
