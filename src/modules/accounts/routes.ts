import { Router } from "express";
import { db, User } from "../../config/db";
import { env } from "../../config/env";
import { tokensFor, verifyToken } from "../core/auth";
import { digest, matches, newOtp } from "../core/crypto";
import { ApiError } from "../core/errors";
import { normalizePhone } from "../core/phone";
import { sendSms } from "../core/sms";

export const accountsRouter = Router();

export function sessionPayload(user: User) {
  const person = db.data.people.find((p) => p.tenant === user.tenant && p.user_id === user.id) || null;
  return {
    ...tokensFor(user),
    user: { id: user.id, role: user.role, person_id: person ? person.id : null },
  };
}

export function requestOtp(tenant: string, communityName: string, phone: string): boolean {
  const now = new Date();
  const known =
    db.data.users.some((u) => u.tenant === tenant && u.phone === phone) ||
    db.data.invites.some(
      (i) => i.tenant === tenant && i.invitee_phone === phone && i.status === "sent" && new Date(i.expires_at) > now
    );
  if (!known) return false;

  const oneHourAgo = Date.now() - 3600_000;
  const recent = db.data.otps.filter(
    (o) => o.tenant === tenant && o.phone === phone && new Date(o.created_at).getTime() > oneHourAgo
  ).length;
  if (recent >= env.OTP_MAX_PER_HOUR) return false;

  for (const o of db.data.otps) {
    if (o.tenant === tenant && o.phone === phone && !o.consumed) o.consumed = true;
  }
  const code = newOtp();
  db.data.otps.push({
    id: db.nextId(),
    tenant,
    phone,
    code_hash: digest("otp", phone, code),
    expires_at: new Date(Date.now() + env.OTP_TTL_SECONDS * 1000).toISOString(),
    attempts: 0,
    consumed: false,
    created_at: now.toISOString(),
  });
  db.save();
  sendSms(phone, `${code} is your ${communityName} login code. Do not share it.`);
  return true;
}

export function verifyOtp(tenant: string, phone: string, code: string): boolean {
  const now = new Date();
  const otp = [...db.data.otps]
    .reverse()
    .find((o) => o.tenant === tenant && o.phone === phone && !o.consumed && new Date(o.expires_at) > now);
  if (!otp) return false;
  if (otp.attempts >= env.OTP_MAX_ATTEMPTS) {
    otp.consumed = true;
    db.save();
    return false;
  }
  if (matches(otp.code_hash, digest("otp", phone, String(code)))) {
    otp.consumed = true;
    db.save();
    return true;
  }
  otp.attempts += 1;
  db.save();
  return false;
}

accountsRouter.post("/otp/request/", (req, res, next) => {
  try {
    const phone = normalizePhone(req.body?.phone);
    requestOtp(req.tenant.schema_name, req.tenant.name, phone);
    res.json({ detail: "If this number can sign in or has an invite, a code was sent." });
  } catch (e) {
    next(e);
  }
});

accountsRouter.post("/otp/verify/", (req, res, next) => {
  try {
    const phone = normalizePhone(req.body?.phone);
    if (!verifyOtp(req.tenant.schema_name, phone, req.body?.code || "")) {
      throw new ApiError("invalid_otp", "The code is wrong or has expired.");
    }
    const user = db.data.users.find((u) => u.tenant === req.tenant.schema_name && u.phone === phone);
    if (!user) throw new ApiError("invite_required", "Joining is by invitation only.", 403);
    if (!user.is_active) {
      const person = db.data.people.find((p) => p.tenant === user.tenant && p.user_id === user.id);
      if (person && person.status === "pending") {
        throw new ApiError("pending_approval", "Your request to join is waiting for the admin's approval.", 403);
      }
      throw new ApiError("account_disabled", "This account has been deactivated. Please contact your community admin.", 403);
    }
    res.json(sessionPayload(user));
  } catch (e) {
    next(e);
  }
});

export const tokenRefreshHandler = (req: any, res: any, next: any) => {
  try {
    const raw = req.body?.refresh;
    if (!raw) throw new ApiError("invalid_token", "Refresh token is required.", 400);
    const payload = verifyToken(raw);
    if (payload.token_type !== "refresh" || payload.tenant !== req.tenant.schema_name) {
      throw new ApiError("invalid_token", "Invalid refresh token.", 401);
    }
    const user = db.data.users.find((u) => u.id === payload.user_id && u.tenant === req.tenant.schema_name && u.is_active);
    if (!user) throw new ApiError("invalid_token", "User not found.", 401);
    res.json(tokensFor(user));
  } catch (e) {
    next(e instanceof ApiError ? e : new ApiError("invalid_token", "Invalid or expired refresh token.", 401));
  }
};
