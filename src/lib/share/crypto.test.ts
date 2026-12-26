import { beforeAll, describe, expect, it } from "vitest";
import {
  createCopyKey,
  decryptCopy,
  encryptCopy,
  fromBase64,
  keysFromPassword,
  openCopyKey,
  type PasswordKeys,
  toBase64,
} from "./crypto";

const EMAIL = "ann@example.com";
const PASSWORD = "correct horse battery";
const TEXT = JSON.stringify({ goals: [{ title: "우울증 치료 받기", note: "아무에게도 말하지 않기" }] });

let ann: PasswordKeys;
beforeAll(async () => {
  ann = await keysFromPassword(EMAIL, PASSWORD);
}, 30_000);

describe("what is made from the password", () => {
  it("is the same on every device, however the email is typed", async () => {
    const other = await keysFromPassword("  Ann@Example.com ", PASSWORD);
    expect(other.loginSecret).toBe(ann.loginSecret);
    const { protectedKey } = await createCopyKey(ann.guard, "u1");
    await expect(openCopyKey(other.guard, protectedKey, "u1")).resolves.toBeInstanceOf(CryptoKey);
  }, 30_000);

  it("is different for another password or another person", async () => {
    const [wrong, bob] = await Promise.all([keysFromPassword(EMAIL, "correct horse batterz"), keysFromPassword("bob@example.com", PASSWORD)]);
    expect(new Set([ann, wrong, bob].map((keys) => keys.loginSecret)).size).toBe(3);
    const { protectedKey } = await createCopyKey(ann.guard, "u1");
    await expect(openCopyKey(wrong.guard, protectedKey, "u1")).rejects.toThrow();
    await expect(openCopyKey(bob.guard, protectedKey, "u1")).rejects.toThrow();
  }, 30_000);

  it("doesn't let the login secret open anything", async () => {
    const { protectedKey } = await createCopyKey(ann.guard, "u1");
    const secret = await crypto.subtle.importKey("raw", fromBase64(ann.loginSecret), "AES-GCM", false, ["decrypt"]);
    await expect(openCopyKey(secret, protectedKey, "u1")).rejects.toThrow();
    expect(ann.loginSecret).not.toContain(PASSWORD);
    // Fits the limits the login library puts on passwords.
    expect(ann.loginSecret).toHaveLength(44);
  });

  it("can't be read back out of the browser", async () => {
    const { key } = await createCopyKey(ann.guard, "u1");
    for (const secret of [key, ann.guard]) await expect(crypto.subtle.exportKey("raw", secret)).rejects.toThrow();
  });
});

describe("the encrypted copy", () => {
  it("opens on another device with the same password", async () => {
    const { key, protectedKey } = await createCopyKey(ann.guard, "u1");
    const data = await encryptCopy(key, TEXT, "u1", 3);
    const elsewhere = await openCopyKey(ann.guard, protectedKey, "u1");
    expect(await decryptCopy(elsewhere, data, "u1", 3)).toBe(TEXT);
  });

  it("shows nothing of what is in it", async () => {
    const { key } = await createCopyKey(ann.guard, "u1");
    const [data, again] = await Promise.all([encryptCopy(key, TEXT, "u1", 1), encryptCopy(key, TEXT, "u1", 1)]);
    expect(data).not.toBe(again);
    const bytes = new TextDecoder("latin1").decode(fromBase64(data));
    for (const word of ["goals", "title", "note"]) expect(bytes).not.toContain(word);
    // One more goal doesn't change its size.
    expect((await encryptCopy(key, `${TEXT}${TEXT}`, "u1", 1)).length).toBe(data.length);
  });

  it("is refused when anything about it was changed", async () => {
    const { key } = await createCopyKey(ann.guard, "u1");
    const data = await encryptCopy(key, TEXT, "u1", 3);
    const bytes = fromBase64(data);
    bytes[40] ^= 1;
    await expect(decryptCopy(key, toBase64(bytes), "u1", 3)).rejects.toThrow();
    // An old version, or someone else's copy, handed out as this one.
    await expect(decryptCopy(key, data, "u1", 4)).rejects.toThrow();
    await expect(decryptCopy(key, data, "u2", 3)).rejects.toThrow();
  });

  it("holds years of plans", async () => {
    const { key } = await createCopyKey(ann.guard, "u1");
    const long = JSON.stringify(Array.from({ length: 5000 }, (_, i) => ({ id: crypto.randomUUID(), title: `할 일 ${i}` })));
    expect(await decryptCopy(key, await encryptCopy(key, long, "u1", 1), "u1", 1)).toBe(long);
  });
});
