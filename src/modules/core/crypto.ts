import crypto from "crypto";
import { env } from "../../config/env";

const INVITE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function digest(purpose: string, ...parts: string[]): string {
  const msg = [purpose, ...parts].join(":");
  return crypto.createHmac("sha256", env.SECRET_KEY).update(msg).digest("hex");
}

export function matches(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function newInviteCode(): string {
  let out = "";
  for (let i = 0; i < 8; i++) {
    out += INVITE_ALPHABET[crypto.randomInt(INVITE_ALPHABET.length)];
  }
  return out;
}

export function newOtp(): string {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
}
