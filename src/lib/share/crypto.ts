/**
 * Encrypts the shared copy, so that the server stores something it cannot read.
 *
 * The password never leaves the device. Two unrelated values are made from it:
 * a login secret, which the server gets to check who is asking, and a key that
 * stays here. That key protects the copy's own key, a random one, and the
 * server keeps the copy and the protected key side by side. Whoever has only
 * what is on the server can do no better than guess passwords one by one, and
 * the many rounds make every guess slow.
 *
 * A recovery link does what the password does, for people who forgot theirs.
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

/** Makes values from the same secret that have nothing to do with each other. */
const forPurpose = (purpose: string) => ({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(), info: encode(purpose) });
const AES = { name: "AES-GCM", length: 256 };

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
  const [secret, guard] = await Promise.all([
    subtle.deriveBits(forPurpose("plan/1/login"), root, 256),
    subtle.deriveKey(forPurpose("plan/1/guard"), root, AES, false, ["encrypt", "decrypt"]),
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

const keyContext = (userId: string) => `key/${userId}`;

/** A new random key for a shared copy, and the same key protected for the server to keep. */
export async function createCopyKey(guard: CryptoKey, userId: string) {
  const raw = crypto.getRandomValues(new Uint8Array(32));
  return { key: await asCopyKey(raw), protectedKey: await seal(guard, raw, keyContext(userId)) };
}

export const openCopyKey = async (guard: CryptoKey, protectedKey: string, userId: string) =>
  asCopyKey(await unseal(guard, protectedKey, keyContext(userId)));

/** A key to take the place of `old`, for when the password changes. The recovery link opens this one too. */
export async function replaceCopyKey(guard: CryptoKey, userId: string, old: CryptoKey, recovery?: Recovery) {
  const raw = crypto.getRandomValues(new Uint8Array(32));
  const key = await asCopyKey(raw);
  return {
    key,
    protectedKey: await seal(guard, raw, keyContext(userId)),
    recovery: recovery ? await protectForLink(raw, key, await provenPoint(recovery, old, userId), userId) : null,
  };
}

/* ---- The recovery link ---- */

/*
 * The link holds the secret half of a key pair. With the other half, the
 * point, any device can protect the copy's key for the link without having the
 * link itself. That way it still works after the password has changed.
 */

/** What the server keeps for the link. Without the link, none of it opens anything. */
export type Recovery = {
  point: string;
  /** The point again, encrypted with the copy's key. */
  proof: string;
  /** The copy's key, protected for the link. */
  key: string;
};

const CURVE = { name: "ECDH", namedCurve: "P-256" };
const proofContext = (userId: string) => `recovery/${userId}`;

async function createPair() {
  const { privateKey } = await crypto.subtle.generateKey(CURVE, true, ["deriveBits"]);
  const { x, y, d } = await crypto.subtle.exportKey("jwk", privateKey);
  return { privateKey, point: `${x}.${y}`, code: d! };
}

/** `code` is the secret half. Browsers want the point along with it. */
function importHalf(point: string, code?: string): Promise<CryptoKey> {
  const [x, y] = point.split(".");
  const half = { kty: "EC", crv: "P-256", x, y, ...(code ? { d: code } : {}) };
  return crypto.subtle.importKey("jwk", half, CURVE, false, code ? ["deriveBits"] : []);
}

/** A key that takes the secret half of one pair and the point of the other to work out, either way round. */
async function agree(half: CryptoKey, point: string, points: string): Promise<CryptoKey> {
  const { subtle } = crypto;
  const shared = await subtle.deriveBits({ name: "ECDH", public: await importHalf(point) }, half, 256);
  const root = await subtle.importKey("raw", shared, "HKDF", false, ["deriveKey"]);
  return subtle.deriveKey(forPurpose(`plan/1/recovery/${points}`), root, AES, false, ["encrypt", "decrypt"]);
}

async function protectForLink(raw: Bytes, key: CryptoKey, point: string, userId: string): Promise<Recovery> {
  const once = await createPair();
  const shared = await agree(once.privateKey, point, `${once.point}/${point}`);
  return {
    point,
    proof: await seal(key, encode(point), proofContext(userId)),
    key: `${once.point}:${await seal(shared, raw, keyContext(userId))}`,
  };
}

/** Goes by the encrypted point. The server could have put one of its own in place of the other. */
const provenPoint = async ({ proof }: Recovery, key: CryptoKey, userId: string) =>
  new TextDecoder().decode(await unseal(key, proof, proofContext(userId)));

async function openForLink(code: string, { point, key }: Recovery, userId: string): Promise<Bytes> {
  const [once = "", sealed = ""] = key.split(":");
  const shared = await agree(await importHalf(point, code), once, `${once}/${point}`);
  return unseal(shared, sealed, keyContext(userId));
}

/** Whether this can be the part of a link that matters. Mail apps sometimes cut links off. */
export const isRecoveryCode = (text: string) => /^[A-Za-z0-9_-]{43}$/.test(text);

/** Proves to the server that the person has the link, but opens nothing. */
export async function secretFromLink(code: string): Promise<string> {
  const root = await crypto.subtle.importKey("raw", encode(code), "HKDF", false, ["deriveBits"]);
  const secret = await crypto.subtle.deriveBits(forPurpose("plan/1/recovery/login"), root, 256);
  return toBase64(new Uint8Array(secret));
}

/** Makes the link. Takes the password, because a browser doesn't show the copy's key even to the app. */
export async function createRecovery(guard: CryptoKey, protectedKey: string, userId: string) {
  const raw = await unseal(guard, protectedKey, keyContext(userId));
  const { point, code } = await createPair();
  return {
    code,
    /** How the server recognizes the link. */
    hash: await digest(await secretFromLink(code)),
    recovery: await protectForLink(raw, await asCopyKey(raw), point, userId),
  };
}

export const openCopyKeyWithLink = async (code: string, recovery: Recovery, userId: string) =>
  asCopyKey(await openForLink(code, recovery, userId));

/** Opens the copy's key with the link and protects it with a new password. */
export const protectWithPassword = async (code: string, recovery: Recovery, guard: CryptoKey, userId: string) =>
  seal(guard, await openForLink(code, recovery, userId), keyContext(userId));

/* ---- The copy ---- */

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
