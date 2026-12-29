import { beforeAll, describe, expect, it } from "vitest";
import {
  createCopyKey,
  createRecovery,
  decryptCopy,
  digest,
  encryptCopy,
  fromBase64,
  isRecoveryCode,
  keysFromPassword,
  openCopyKey,
  openCopyKeyWithLink,
  type PasswordKeys,
  protectWithPassword,
  replaceCopyKey,
  secretFromLink,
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

describe("the recovery link", () => {
  /** A copy that was sealed with `key`, and whether another key opens it. */
  const sealed = async (key: CryptoKey) => {
    const data = await encryptCopy(key, TEXT, "u1", 1);
    return (other: CryptoKey) => decryptCopy(other, data, "u1", 1);
  };

  it("opens the copy without the password", async () => {
    const { key, protectedKey } = await createCopyKey(ann.guard, "u1");
    const { code, recovery } = await createRecovery(ann.guard, protectedKey, "u1");
    const open = await sealed(key);
    expect(await open(await openCopyKeyWithLink(code, recovery, "u1"))).toBe(TEXT);
    expect(isRecoveryCode(code)).toBe(true);
    // Mail apps leave a "-" or "_" at the end out of a link.
    expect(code).toMatch(/[A-Za-z0-9]$/);
  });

  it("lets the person choose a new password for the same copy", async () => {
    const { key, protectedKey } = await createCopyKey(ann.guard, "u1");
    const { code, recovery } = await createRecovery(ann.guard, protectedKey, "u1");
    const later = await keysFromPassword(EMAIL, "another password");
    const again = await protectWithPassword(code, recovery, later.guard, "u1");
    const open = await sealed(key);
    expect(await open(await openCopyKey(later.guard, again, "u1"))).toBe(TEXT);
    await expect(openCopyKey(ann.guard, again, "u1")).rejects.toThrow();
  }, 30_000);

  it("still works after the password changed, however often", async () => {
    const first = await createCopyKey(ann.guard, "u1");
    const { code, recovery } = await createRecovery(ann.guard, first.protectedKey, "u1");
    let { key } = first;
    let current = recovery;
    for (let i = 0; i < 3; i++) {
      const next = await replaceCopyKey(ann.guard, "u1", key, current);
      const open = await sealed(next.key);
      expect(await open(await openCopyKeyWithLink(code, next.recovery!, "u1"))).toBe(TEXT);
      // The key from before is of no more use.
      await expect(open(key)).rejects.toThrow();
      await expect(open(await openCopyKeyWithLink(code, current, "u1"))).rejects.toThrow();
      key = next.key;
      current = next.recovery!;
    }
  });

  it("doesn't get the next key when the server puts its own link in its place", async () => {
    const mine = await createCopyKey(ann.guard, "u1");
    const theirs = await createCopyKey(ann.guard, "u1");
    const { recovery } = await createRecovery(ann.guard, mine.protectedKey, "u1");
    const forged = await createRecovery(ann.guard, theirs.protectedKey, "u1");
    await expect(replaceCopyKey(ann.guard, "u1", mine.key, forged.recovery)).rejects.toThrow();
    // Only the proof counts, so swapping the rest gets them nowhere.
    const mixed = { ...recovery, point: forged.recovery.point };
    const next = await replaceCopyKey(ann.guard, "u1", mine.key, mixed);
    expect(next.recovery!.point).toBe(recovery.point);
    await expect(openCopyKeyWithLink(forged.code, next.recovery!, "u1")).rejects.toThrow();
  });

  it("is only for one copy and one person", async () => {
    const mine = await createCopyKey(ann.guard, "u1");
    const { code, recovery } = await createRecovery(ann.guard, mine.protectedKey, "u1");
    const other = await createRecovery(ann.guard, mine.protectedKey, "u1");
    await expect(openCopyKeyWithLink(other.code, recovery, "u1")).rejects.toThrow();
    await expect(openCopyKeyWithLink(code, recovery, "u2")).rejects.toThrow();
  });

  it("shows the server a secret that opens nothing", async () => {
    const { protectedKey } = await createCopyKey(ann.guard, "u1");
    const { code, hash, recovery } = await createRecovery(ann.guard, protectedKey, "u1");
    const secret = await secretFromLink(code);
    expect(await digest(secret)).toBe(hash);
    expect(secret).toHaveLength(44);
    expect(JSON.stringify([secret, hash, recovery])).not.toContain(code);
  });

  it("can't be made without the password", async () => {
    const { protectedKey } = await createCopyKey(ann.guard, "u1");
    const wrong = await keysFromPassword(EMAIL, "correct horse batterz");
    await expect(createRecovery(wrong.guard, protectedKey, "u1")).rejects.toThrow();
  }, 30_000);

  it("is recognized as cut off", () => {
    const code = "A".repeat(43);
    expect(isRecoveryCode(code)).toBe(true);
    for (const cut of ["", code.slice(1), `${code}A`, code.replace("A", "="), `${code} `]) expect(isRecoveryCode(cut)).toBe(false);
  });
});
