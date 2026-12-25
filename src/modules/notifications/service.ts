import { db } from "../../config/db";

export function notify(tenant: string, personId: number, kind: string, text: string, payload: Record<string, unknown> = {}) {
  const n = {
    id: db.nextId(),
    tenant,
    person_id: personId,
    kind,
    text,
    payload,
    created_at: new Date().toISOString(),
    read_at: null,
  };
  db.data.notifications.push(n);
  db.save();
  return n;
}

export function notifyAdmins(tenant: string, kind: string, text: string, payload: Record<string, unknown> = {}) {
  const adminUserIds = new Set(
    db.data.users.filter((u) => u.tenant === tenant && u.role === "admin").map((u) => u.id)
  );
  for (const p of db.data.people.filter((x) => x.tenant === tenant && x.user_id && adminUserIds.has(x.user_id))) {
    notify(tenant, p.id, kind, text, payload);
  }
}
