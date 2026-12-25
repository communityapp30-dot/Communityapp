import { Router } from "express";
import { db } from "../../config/db";
import { requireAuth } from "../../middleware";

export const notificationsRouter = Router();
notificationsRouter.use(requireAuth);

notificationsRouter.get("/", (req, res) => {
  const me = db.data.people.find((p) => p.tenant === req.tenant.schema_name && p.user_id === req.user!.id)!;
  const rows = db.data.notifications
    .filter((n) => n.tenant === req.tenant.schema_name && n.person_id === me.id)
    .reverse();
  const limit = Math.min(Number(req.query.limit || 20), 100);
  const offset = Number(req.query.offset || 0);
  res.json({
    count: rows.length,
    results: rows.slice(offset, offset + limit).map((n) => ({
      id: n.id,
      kind: n.kind,
      text: n.text,
      payload: n.payload,
      created_at: n.created_at,
      read: n.read_at !== null,
    })),
  });
});

notificationsRouter.post("/read-all/", (req, res) => {
  const me = db.data.people.find((p) => p.tenant === req.tenant.schema_name && p.user_id === req.user!.id)!;
  const now = new Date().toISOString();
  let marked = 0;
  for (const n of db.data.notifications) {
    if (n.tenant === req.tenant.schema_name && n.person_id === me.id && n.read_at === null) {
      n.read_at = now;
      marked++;
    }
  }
  db.save();
  res.json({ marked });
});
