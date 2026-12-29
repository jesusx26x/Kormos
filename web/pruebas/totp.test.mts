import assert from "node:assert/strict";
import { test } from "node:test";
import { codeAt, fromBase32, hashRecoveryCode, matchStep, newRecoveryCodes, newSecret, normalizeCode, stepAt, toBase32 } from "../src/payload/twoStep/totp";

test("genera los códigos de los ejemplos oficiales (RFC 6238)", () => {
  const secret = toBase32(Buffer.from("12345678901234567890"));
  // El estándar da 8 dígitos; las aplicaciones usan los 6 últimos
  for (const [seconds, code] of [[59, "94287082"], [1111111109, "07081804"], [1111111111, "14050471"], [1234567890, "89005924"], [2000000000, "69279037"], [20000000000, "65353130"]] as const) {
    assert.equal(codeAt(secret, stepAt(seconds * 1000)), code.slice(2));
  }
});

test("base32 ida y vuelta", () => {
  assert.equal(toBase32(Buffer.from("foobar")), "MZXW6YTBOI");
  const secret = newSecret();
  assert.equal(secret.length, 32);
  assert.equal(toBase32(fromBase32(secret)), secret);
});

test("acepta 30 segundos de diferencia y nada más", () => {
  const secret = newSecret();
  const now = 1_800_000_000_000;
  const step = stepAt(now);
  for (const offset of [-1, 0, 1]) assert.equal(matchStep(secret, codeAt(secret, step + offset), now), step + offset);
  for (const offset of [-2, 2]) assert.equal(matchStep(secret, codeAt(secret, step + offset), now), null);
});

test("los códigos de recuperación se reconocen aunque se escriban de otra forma", () => {
  const codes = newRecoveryCodes();
  assert.equal(new Set(codes).size, 10);
  assert.match(codes[0], /^[A-Z2-7]{5}-[A-Z2-7]{5}$/);
  assert.equal(hashRecoveryCode(` ${codes[0].toLowerCase().replace("-", " ")} `), hashRecoveryCode(codes[0]));
  assert.equal(normalizeCode({ $ne: null }), "");
});
