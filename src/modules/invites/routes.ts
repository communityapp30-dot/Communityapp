import { Router } from "express";
import { db, Invite, Relation } from "../../config/db";
import { env } from "../../config/env";
import { requireAuth } from "../../middleware";
import { sessionPayload, verifyOtp } from "../accounts/routes";
import { digest, matches, newInviteCode } from "../core/crypto";
import { ApiError } from "../core/errors";
import { normalizePhone } from "../core/phone";
import { sendSms } from "../core/sms";
import { applyRelation } from "../members/service";
import { notifyAdmins } from "../notifications/service";

export const invitesRouter = Router();

const VALID_RELATIONS: Relation[] = ["parent", "child", "spouse", "sibling", "other"];

function expireOld(tenant: string) {
  const now = new Date();
  for (const i of db.data.invites) {
    if (i.tenant === tenant && i.status === "sent" && new Date(i.expires_at) <= now) {
      i.status = "expired";
    }
  }
}

function calcAge(dobStr: string): number {
  const dob = new Date(dobStr);
  const now = new Date();
  let age = now.getFullYear() - dob.getFullYear();
  const m = now.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < dob.getDate())) age--;
  return age;
}

function inviteDict(i: Invite) {
  return {
    id: i.id,
    phone: i.invitee_phone,
    name: i.invitee_name,
    relationship: i.proposed_relation,
    corrected_relationship: i.corrected_relation,
    status: i.status,
    relation_state: i.relation_state,
    expires_at: i.expires_at,
  };
}

invitesRouter.post("/preview/", (req, res, next) => {
  try {
    const phone = normalizePhone(req.body?.phone);
    const code = String(req.body?.invite_code || "").trim().toUpperCase();
    expireOld(req.tenant.schema_name);
    const invite = db.data.invites.find(
      (i) => i.tenant === req.tenant.schema_name && i.invitee_phone === phone && i.status === "sent"
    );
    if (!invite || !matches(invite.code_hash, digest("invite", code))) {
      throw new ApiError("invalid_invite", "Invite code is wrong or has expired.", 400);
    }
    const inviter = db.data.people.find((p) => p.id === invite.inviter_id);
    res.json({
      inviter_name: inviter?.full_name || "",
      relationship: invite.proposed_relation,
      expires_at: invite.expires_at,
    });
  } catch (e) {
    next(e);
  }
});

invitesRouter.post("/redeem/", (req, res, next) => {
  try {
    const phone = normalizePhone(req.body?.phone);
    const code = String(req.body?.invite_code || "").trim().toUpperCase();
    const otp = String(req.body?.otp || "");
    const fullName = String(req.body?.full_name || "").trim();
    const gender = req.body?.gender as "M" | "F" | "O";
    const dob = String(req.body?.date_of_birth || "");
    const correction = String(req.body?.relationship || "").trim() as Relation | "";

    if (!fullName || !["M", "F", "O"].includes(gender) || !dob) {
      throw new ApiError("invalid_input", "full_name, gender (M/F/O), and date_of_birth are required.");
    }
    expireOld(req.tenant.schema_name);
    const invite = db.data.invites.find(
      (i) => i.tenant === req.tenant.schema_name && i.invitee_phone === phone && i.status === "sent"
    );
    if (!invite || !matches(invite.code_hash, digest("invite", code))) {
      throw new ApiError("invalid_invite", "Invite code is wrong or has expired.");
    }
    if (!verifyOtp(req.tenant.schema_name, phone, otp)) {
      throw new ApiError("invalid_otp", "The code is wrong or has expired.");
    }
    if (calcAge(dob) < env.MIN_AGE) {
      invite.status = "revoked";
      db.save();
      throw new ApiError("underage", "Only adults aged 18 or older can join.", 403);
    }

    const pending = req.tenant.require_approval;
    const now = new Date().toISOString();
    const user = {
      id: db.nextId(),
      tenant: req.tenant.schema_name,
      phone,
      role: "member" as const,
      date_of_birth: dob,
      is_active: !pending,
      joined_at: now,
    };
    db.data.users.push(user);

    const person = {
      id: db.nextId(),
      tenant: req.tenant.schema_name,
      full_name: fullName,
      gender,
      is_deceased: false,
      status: pending ? ("pending" as const) : ("active" as const),
      user_id: user.id,
      city: "",
      profession: "",
      bio: "",
      created_by_id: invite.inviter_id,
      created_at: now,
    };
    db.data.people.push(person);

    const effectiveRelation: Relation =
      correction && VALID_RELATIONS.includes(correction) ? correction : invite.proposed_relation;
    invite.corrected_relation = correction && VALID_RELATIONS.includes(correction) ? correction : "";
    invite.relation_state = correction && correction !== invite.proposed_relation ? "disputed" : "confirmed";
    invite.resulting_person_id = person.id;
    invite.status = "used";
    invite.used_at = now;

    if (!pending) {
      const inviter = db.data.people.find((p) => p.id === invite.inviter_id);
      if (inviter && effectiveRelation !== "other") {
        applyRelation(req.tenant.schema_name, inviter, person, effectiveRelation);
      }
    } else {
      notifyAdmins(req.tenant.schema_name, "pending_approval", `${fullName} is waiting for approval.`, { person_id: person.id });
    }
    db.save();

    if (pending) {
      res.status(202).json({ status: "pending_approval", detail: "Waiting for admin approval." });
      return;
    }
    res.status(201).json(sessionPayload(user));
  } catch (e) {
    next(e);
  }
});

invitesRouter.use(requireAuth);

invitesRouter.get("/", (req, res) => {
  const me = db.data.people.find((p) => p.tenant === req.tenant.schema_name && p.user_id === req.user!.id)!;
  const rows = db.data.invites
    .filter((i) => i.tenant === req.tenant.schema_name && i.inviter_id === me.id)
    .reverse()
    .slice(0, 50)
    .map(inviteDict);
  res.json(rows);
});

invitesRouter.post("/", (req, res, next) => {
  try {
    const me = db.data.people.find((p) => p.tenant === req.tenant.schema_name && p.user_id === req.user!.id)!;
    const confirmAdult = Boolean(req.body?.confirm_adult);
    if (!confirmAdult) {
      throw new ApiError("adult_confirmation_required", "Invitations can only be sent to people aged 18 or older. Please confirm.");
    }
    const phone = normalizePhone(req.body?.phone);
    const relation = String(req.body?.relationship || "") as Relation;
    const name = String(req.body?.name || "").slice(0, 150);
    if (!VALID_RELATIONS.includes(relation)) {
      throw new ApiError("invalid_relationship", "Choose how this person is related to you.");
    }
    if (relation === "other" && req.user!.role !== "admin") {
      throw new ApiError("relationship_not_allowed", "You can invite your parents, children, husband or wife, and full brothers or sisters.");
    }
    if (db.data.users.some((u) => u.tenant === req.tenant.schema_name && u.phone === phone)) {
      throw new ApiError("already_member", "This person is already a member.", 409);
    }
    expireOld(req.tenant.schema_name);
    if (db.data.invites.some((i) => i.tenant === req.tenant.schema_name && i.invitee_phone === phone && i.status === "sent")) {
      throw new ApiError("already_invited", "An invite is already waiting for this number.", 409);
    }
    if (req.user!.role !== "admin") {
      const since = Date.now() - 86400_000;
      const sentToday = db.data.invites.filter(
        (i) => i.tenant === req.tenant.schema_name && i.inviter_id === me.id && new Date(i.created_at).getTime() > since
      ).length;
      if (sentToday >= req.tenant.invite_daily_quota) {
        throw new ApiError("quota_exceeded", "You have reached today's invite limit.", 429);
      }
    }
    const code = newInviteCode();
    const invite: Invite = {
      id: db.nextId(),
      tenant: req.tenant.schema_name,
      inviter_id: me.id,
      invitee_phone: phone,
      invitee_name: name,
      proposed_relation: relation,
      corrected_relation: "",
      relation_state: "confirmed",
      target_person_id: null,
      resulting_person_id: null,
      adult_confirmed: true,
      code_hash: digest("invite", code),
      status: "sent",
      expires_at: new Date(Date.now() + env.INVITE_TTL_DAYS * 86400_000).toISOString(),
      created_at: new Date().toISOString(),
      used_at: null,
    };
    db.data.invites.push(invite);
    db.save();
    sendSms(phone, `${me.full_name} invited you to join ${req.tenant.name}. Invite code: ${code}. ${env.APP_DOWNLOAD_URL}`.trim());
    res.status(201).json(inviteDict(invite));
  } catch (e) {
    next(e);
  }
});

invitesRouter.post("/:id/revoke/", (req, res, next) => {
  const me = db.data.people.find((p) => p.tenant === req.tenant.schema_name && p.user_id === req.user!.id)!;
  const invite = db.data.invites.find((i) => i.tenant === req.tenant.schema_name && i.id === Number(req.params.id));
  if (!invite || (invite.inviter_id !== me.id && req.user!.role !== "admin")) {
    return next(new ApiError("not_found", "Invite not found.", 404));
  }
  if (invite.status === "sent") {
    invite.status = "revoked";
    db.save();
  }
  res.json(inviteDict(invite));
});

invitesRouter.post("/:id/relation/", (req, res, next) => {
  const invite = db.data.invites.find((i) => i.tenant === req.tenant.schema_name && i.id === Number(req.params.id));
  if (!invite) return next(new ApiError("not_found", "Invite not found.", 404));
  const action = String(req.body?.action || "");
  if (action === "confirm") invite.relation_state = "confirmed";
  else if (action === "dispute") invite.relation_state = "disputed";
  else return next(new ApiError("invalid_action", "Action must be confirm or dispute."));
  db.save();
  res.json(inviteDict(invite));
});
