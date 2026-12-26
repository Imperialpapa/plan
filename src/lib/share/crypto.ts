/**
 * Encrypts the shared copy, so that the server stores something it cannot read.
 *
 * The password never leaves the device. Two unrelated values are made from it:
 * a login secret, which the server gets to check who is asking, and a key that
 * stays here. That key protects the copy's own key, a random one, and the
 * server keeps the copy and the protected key side by side. Whoever has only
 * what is on the server can do no better than guess passwords one by one, and
 * the many rounds make every guess slow.
 */

/** What OWASP's Password Storage Cheat Sheet asks for with PBKDF2 and SHA-256. */
const ROUNDS = 600_000;
/** A nonce for AES-GCM. */
const NONCE_BYTES = 12;
/** Sizes are rounded up to this, so they don't give away every small change. */
const BLOCK_BYTES = 4096;

type Bytes = Uint8Array<ArrayBuffer>;

const encode = (text: string) => new TextEncoder().encode(text) as Bytes;

export function toBase64(bytes: Bytes): string {
  let binary = "";
  // In pieces, because a long list of arguments overflows the stack.
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

export const fromBase64 = (text: string): Bytes => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

export const digest = async (text: string) =>
  toBase64(new Uint8Array(await crypto.subtle.digest("SHA-256", encode(text))));

/** The way an email is written must not change the key. */
export const normalizeEmail = (email: string) => email.trim().normalize("NFKC").toLowerCase();

export type PasswordKeys = {
  /** Proves to the server that the person knows the password. */
  loginSecret: string;
  /** Protects the copy's key. Never leaves the device. */
  guard: CryptoKey;
};

export async function keysFromPassword(email: string, password: string): Promise<PasswordKeys> {
  const { subtle } = crypto;
  const typed = await subtle.importKey("raw", encode(password.normalize("NFKC")), "PBKDF2", false, ["deriveBits"]);
  // A new device knows nothing but the email and the password, so the salt has to come from the email.
  const salt = await subtle.digest("SHA-256", encode(`plan/1/${normalizeEmail(email)}`));
  const stretched = await subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: ROUNDS }, typed, 256);

  const root = await subtle.importKey("raw", stretched, "HKDF", false, ["deriveBits", "deriveKey"]);
  const forPurpose = (purpose: string) => ({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(), info: encode(purpose) });
  const [secret, guard] = await Promise.all([
    subtle.deriveBits(forPurpose("plan/1/login"), root, 256),
    subtle.deriveKey(forPurpose("plan/1/guard"), root, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]),
  ]);
  return { loginSecret: toBase64(new Uint8Array(secret)), guard };
}

/** `context` says what is being encrypted. Decrypting fails when it is passed off as something else. */
async function seal(key: CryptoKey, plain: Bytes, context: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(NONCE_BYTES));
  const sealed = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: encode(context) }, key, plain);
  const all = new Uint8Array(NONCE_BYTES + sealed.byteLength);
  all.set(iv);
  all.set(new Uint8Array(sealed), NONCE_BYTES);
  return toBase64(all);
}

async function unseal(key: CryptoKey, sealed: string, context: string): Promise<Bytes> {
  const all = fromBase64(sealed);
  const algorithm = { name: "AES-GCM", iv: all.subarray(0, NONCE_BYTES), additionalData: encode(context) };
  return new Uint8Array(await crypto.subtle.decrypt(algorithm, key, all.subarray(NONCE_BYTES)));
}

/** The browser uses this key but won't show it, not even to the app itself. */
const asCopyKey = (raw: Bytes) => crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);

/** A new random key for a shared copy, and the same key protected for the server to keep. */
export async function createCopyKey(guard: CryptoKey, userId: string) {
  const raw = crypto.getRandomValues(new Uint8Array(32));
  return { key: await asCopyKey(raw), protectedKey: await seal(guard, raw, `key/${userId}`) };
}

export const openCopyKey = async (guard: CryptoKey, protectedKey: string, userId: string) =>
  asCopyKey(await unseal(guard, protectedKey, `key/${userId}`));

const pipe = async (bytes: Bytes, through: CompressionStream | DecompressionStream): Promise<Bytes> =>
  new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(through)).arrayBuffer());

/** Tied to the account and the version, so an old copy can't be handed out as a new one. */
const copyContext = (userId: string, version: number) => `copy/${userId}/${version}`;

export async function encryptCopy(key: CryptoKey, text: string, userId: string, version: number): Promise<string> {
  const packed = await pipe(encode(text), new CompressionStream("gzip"));
  const padded = new Uint8Array(Math.ceil((4 + packed.length) / BLOCK_BYTES) * BLOCK_BYTES);
  new DataView(padded.buffer).setUint32(0, packed.length);
  padded.set(packed, 4);
  return seal(key, padded, copyContext(userId, version));
}

export async function decryptCopy(key: CryptoKey, data: string, userId: string, version: number): Promise<string> {
  const padded = await unseal(key, data, copyContext(userId, version));
  const length = new DataView(padded.buffer).getUint32(0);
  return new TextDecoder().decode(await pipe(padded.slice(4, 4 + length), new DecompressionStream("gzip")));
}
