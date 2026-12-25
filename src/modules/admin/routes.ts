import { Router } from "express";
import { db } from "../../config/db";
import { requireAdmin, requireAuth } from "../../middleware";
import { ApiError } from "../core/errors";
import { normalizePhone } from "../core/phone";
import { applyRelation } from "../members/service";

export const adminRouter = Router();
adminRouter.use(requireAuth, requireAdmin);

function settingsDict(c: Express.Request["tenant"]) {
  return {
    app_name: c.app_name || c.name,
    brand_primary_color: c.brand_primary_color,
    require_approval: c.require_approval,
    invite_daily_quota: c.invite_daily_quota,
  };
}

adminRouter.get("/dashboard/", (req, res) => {
  const t = req.tenant.schema_name;
  const now = new Date();
  res.json({
    members: db.data.people.filter((p) => p.tenant === t && p.status === "active").length,
    pending_approvals: db.data.people.filter((p) => p.tenant === t && p.status === "pending").length,
    invites_sent: db.data.invites.filter((i) => i.tenant === t && i.status === "sent" && new Date(i.expires_at) > now).length,
    disputes: db.data.invites.filter((i) => i.tenant === t && i.relation_state === "disputed").length,
    posts: db.data.posts.filter((p) => p.tenant === t).length,
    settings: settingsDict(req.tenant),
  });
});

adminRouter.get("/settings/", (req, res) => {
  res.json(settingsDict(req.tenant));
});

adminRouter.patch("/settings/", (req, res, next) => {
  try {
    const c = req.tenant;
    const d = req.body || {};
    if ("app_name" in d) {
      const name = String(d.app_name).trim();
      if (name.length < 1 || name.length > 100) throw new ApiError("invalid_name", "The app name must be 1 to 100 characters.");
      c.app_name = name;
    }
    if ("brand_primary_color" in d) {
      if (!/^#[0-9A-Fa-f]{6}$/.test(String(d.brand_primary_color))) throw new ApiError("invalid_color", "Use a colour like #8B2342.");
      c.brand_primary_color = String(d.brand_primary_color).toUpperCase();
    }
    if ("require_approval" in d) {
      if (typeof d.require_approval !== "boolean") throw new ApiError("invalid_value", "require_approval must be true or false.");
      c.require_approval = d.require_approval;
    }
    if ("invite_daily_quota" in d) {
      const q = d.invite_daily_quota;
      if (!Number.isInteger(q) || q < 1 || q > 100) throw new ApiError("invalid_quota", "The daily invite limit must be between 1 and 100.");
      c.invite_daily_quota = q;
    }
    db.save();
    res.json(settingsDict(c));
  } catch (e) {
    next(e);
  }
});

adminRouter.get("/pending/", (req, res) => {
  const rows = db.data.invites
    .filter((i) => i.tenant === req.tenant.schema_name && i.resulting_person_id !== null)
    .map((i) => {
      const p = db.data.people.find((x) => x.id === i.resulting_person_id && x.status === "pending");
      if (!p) return null;
      const u = db.data.users.find((x) => x.id === p.user_id);
      const inviter = db.data.people.find((x) => x.id === i.inviter_id);
      return {
        id: p.id,
        name: p.full_name,
        phone: u?.phone || "",
        invited_by: inviter?.full_name || "",
        relationship: i.corrected_relation || i.proposed_relation,
      };
    })
    .filter(Boolean);
  res.json(rows);
});

adminRouter.post("/pending/:id/:decision/", (req, res, next) => {
  const person = db.data.people.find(
    (p) => p.tenant === req.tenant.schema_name && p.id === Number(req.params.id) && p.status === "pending"
  );
  if (!person) return next(new ApiError("not_found", "Pending member not found.", 404));
  const user = db.data.users.find((u) => u.id === person.user_id);
  const decision = req.params.decision;
  if (decision === "approve") {
    person.status = "active";
    if (user) user.is_active = true;
    const inv = db.data.invites.find((i) => i.resulting_person_id === person.id);
    if (inv) {
      const inviter = db.data.people.find((x) => x.id === inv.inviter_id);
      const rel = inv.corrected_relation || inv.proposed_relation;
      if (inviter && rel !== "other") applyRelation(req.tenant.schema_name, inviter, person, rel);
    }
  } else if (decision === "reject") {
    person.status = "inactive";
    if (user) user.is_active = false;
  } else {
    return next(new ApiError("invalid_decision", "Use approve or reject."));
  }
  db.save();
  res.json({ id: person.id, status: person.status });
});

adminRouter.get("/members/", (req, res) => {
  const rows = db.data.people
    .filter((p) => p.tenant === req.tenant.schema_name)
    .map((p) => {
      const u = db.data.users.find((x) => x.id === p.user_id);
      return { id: p.id, name: p.full_name, phone: u?.phone || "", status: p.status, role: u?.role || "member" };
    });
  res.json(rows);
});

adminRouter.post("/members/:id/:action/", (req, res, next) => {
  const person = db.data.people.find((p) => p.tenant === req.tenant.schema_name && p.id === Number(req.params.id));
  if (!person) return next(new ApiError("not_found", "Member not found.", 404));
  const user = db.data.users.find((u) => u.id === person.user_id);
  if (req.params.action === "deactivate") {
    person.status = "inactive";
    if (user) user.is_active = false;
  } else if (req.params.action === "reactivate") {
    person.status = "active";
    if (user) user.is_active = true;
  } else {
    return next(new ApiError("invalid_action", "Use deactivate or reactivate."));
  }
  db.save();
  res.json({ id: person.id, status: person.status });
});

adminRouter.post("/import/", (req, res, next) => {
  const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
  if (rows.length > 200) return next(new ApiError("too_many_rows", "Maximum 200 rows per import."));
  let imported = 0;
  for (const r of rows) {
    try {
      const phone = normalizePhone(r.phone);
      const name = String(r.name || "").trim();
      if (!name || db.data.users.some((u) => u.tenant === req.tenant.schema_name && u.phone === phone)) continue;
      const now = new Date().toISOString();
      const user = { id: db.nextId(), tenant: req.tenant.schema_name, phone, role: "member" as const, date_of_birth: null, is_active: true, joined_at: now };
      db.data.users.push(user);
      db.data.people.push({
        id: db.nextId(), tenant: req.tenant.schema_name, full_name: name, gender: "", is_deceased: false,
        status: "active", user_id: user.id, city: String(r.city || ""), profession: String(r.profession || ""),
        bio: "", created_by_id: null, created_at: now,
      });
      imported++;
    } catch {
      // skip invalid rows
    }
  }
  db.save();
  res.json({ imported });
});

adminRouter.get("/disputes/", (req, res) => {
  const rows = db.data.invites
    .filter((i) => i.tenant === req.tenant.schema_name && i.relation_state === "disputed")
    .map((i) => ({
      id: i.id,
      phone: i.invitee_phone,
      proposed_relation: i.proposed_relation,
      corrected_relation: i.corrected_relation,
    }));
  res.json(rows);
});

adminRouter.post("/disputes/:id/resolve/", (req, res, next) => {
  const inv = db.data.invites.find((i) => i.tenant === req.tenant.schema_name && i.id === Number(req.params.id));
  if (!inv) return next(new ApiError("not_found", "Dispute not found.", 404));
  inv.relation_state = "confirmed";
  db.save();
  res.json({ id: inv.id, relation_state: inv.relation_state });
});
