import { Router } from "express";
import { db, Person } from "../../config/db";
import { env } from "../../config/env";
import { requireAuth } from "../../middleware";
import { ApiError } from "../core/errors";
import { buildTree, unionsFor } from "./service";

export const membersRouter = Router();
membersRouter.use(requireAuth);

export function memberCard(p: Person, withPhone = false) {
  const data: Record<string, unknown> = {
    id: p.id,
    name: p.full_name,
    city: p.city,
    profession: p.profession,
    status: p.status,
    is_deceased: p.is_deceased,
  };
  if (withPhone && p.user_id) {
    const user = db.data.users.find((u) => u.id === p.user_id);
    if (user) {
      data.phone = user.phone;
      data.bio = p.bio;
      data.gender = p.gender;
    }
  }
  return data;
}

membersRouter.get("/members/", (req, res) => {
  const q = String(req.query.q || "").trim().toLowerCase();
  const limit = Math.min(Number(req.query.limit || 20), 100);
  const offset = Number(req.query.offset || 0);
  let rows = db.data.people
    .filter((p) => p.tenant === req.tenant.schema_name && p.status === "active")
    .sort((a, b) => a.full_name.localeCompare(b.full_name));
  if (q) {
    rows = rows.filter(
      (p) =>
        p.full_name.toLowerCase().includes(q) ||
        p.city.toLowerCase().includes(q) ||
        p.profession.toLowerCase().includes(q)
    );
  }
  const page = rows.slice(offset, offset + limit).map((p) => memberCard(p));
  res.json({ count: rows.length, results: page });
});

membersRouter.get("/members/:id/", (req, res, next) => {
  const p = db.data.people.find(
    (x) => x.tenant === req.tenant.schema_name && x.id === Number(req.params.id) && x.status === "active"
  );
  if (!p) return next(new ApiError("not_found", "Member not found.", 404));
  res.json(memberCard(p, true));
});

membersRouter.get("/me/", (req, res) => {
  const person = db.data.people.find((p) => p.tenant === req.tenant.schema_name && p.user_id === req.user!.id)!;
  const union = [...unionsFor(req.tenant.schema_name, person.id)].reverse()[0];
  res.json({
    ...memberCard(person, true),
    role: req.user!.role,
    minor_children_count: union ? union.minor_children_count : 0,
  });
});

membersRouter.patch("/me/", (req, res) => {
  const person = db.data.people.find((p) => p.tenant === req.tenant.schema_name && p.user_id === req.user!.id)!;
  if (typeof req.body?.city === "string") person.city = req.body.city.slice(0, 100);
  if (typeof req.body?.profession === "string") person.profession = req.body.profession.slice(0, 100);
  if (typeof req.body?.bio === "string") person.bio = req.body.bio.slice(0, 500);
  db.save();
  const union = [...unionsFor(req.tenant.schema_name, person.id)].reverse()[0];
  res.json({
    ...memberCard(person, true),
    role: req.user!.role,
    minor_children_count: union ? union.minor_children_count : 0,
  });
});

membersRouter.get("/tree/", (req, res, next) => {
  const me = db.data.people.find((p) => p.tenant === req.tenant.schema_name && p.user_id === req.user!.id)!;
  const rootId = req.query.root ? Number(req.query.root) : me.id;
  const root = db.data.people.find((p) => p.tenant === req.tenant.schema_name && p.id === rootId);
  if (!root) return next(new ApiError("not_found", "Person not found.", 404));
  const up = Math.min(Number(req.query.up ?? 2), 4);
  const down = Math.min(Number(req.query.down ?? 2), 4);
  res.json(buildTree(req.tenant.schema_name, root, up, down));
});

membersRouter.post("/me/minor-children/", (req, res, next) => {
  const me = db.data.people.find((p) => p.tenant === req.tenant.schema_name && p.user_id === req.user!.id)!;
  let union = [...unionsFor(req.tenant.schema_name, me.id)].reverse()[0];
  if (!union) {
    union = { id: db.nextId(), tenant: req.tenant.schema_name, person_a_id: me.id, person_b_id: null, minor_children_count: 0 };
    db.data.unions.push(union);
  }
  let nextCount = union.minor_children_count;
  if (typeof req.body?.count === "number") nextCount = req.body.count;
  else if (typeof req.body?.delta === "number") nextCount += req.body.delta;
  else return next(new ApiError("invalid_value", "Provide count or delta."));

  if (nextCount < 0 || nextCount > env.MAX_MINOR_CHILDREN) {
    return next(new ApiError("invalid_count", `Minor children count must be between 0 and ${env.MAX_MINOR_CHILDREN}.`));
  }
  union.minor_children_count = nextCount;
  db.save();
  res.json({ minor_children_count: union.minor_children_count });
});
