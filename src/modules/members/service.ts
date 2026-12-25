import { db, Person, Relation, Union } from "../../config/db";

export function unionsFor(tenant: string, personId: number): Union[] {
  return db.data.unions.filter((u) => u.tenant === tenant && (u.person_a_id === personId || u.person_b_id === personId));
}

export function parentsOf(tenant: string, personId: number): Person[] {
  const ids = new Set(db.data.parentLinks.filter((l) => l.tenant === tenant && l.child_id === personId).map((l) => l.parent_id));
  return db.data.people.filter((p) => p.tenant === tenant && ids.has(p.id));
}

export function siblingGroup(tenant: string, initial: number[]): Set<number> {
  const seen = new Set(initial);
  let frontier = new Set(initial);
  while (frontier.size > 0) {
    const found = new Set<number>();
    for (const l of db.data.siblingLinks) {
      if (l.tenant !== tenant) continue;
      if (frontier.has(l.person_a_id) || frontier.has(l.person_b_id)) {
        found.add(l.person_a_id);
        found.add(l.person_b_id);
      }
    }
    frontier = new Set([...found].filter((x) => !seen.has(x)));
    for (const x of frontier) seen.add(x);
  }
  return seen;
}

export function addParentLink(tenant: string, parentId: number, childId: number) {
  if (parentId === childId) return;
  if (!db.data.parentLinks.some((l) => l.tenant === tenant && l.parent_id === parentId && l.child_id === childId)) {
    db.data.parentLinks.push({ id: db.nextId(), tenant, parent_id: parentId, child_id: childId });
  }
}

export function linkSiblings(tenant: string, a: number, b: number) {
  if (a === b) return;
  const [person_a_id, person_b_id] = a < b ? [a, b] : [b, a];
  if (!db.data.siblingLinks.some((l) => l.tenant === tenant && l.person_a_id === person_a_id && l.person_b_id === person_b_id)) {
    db.data.siblingLinks.push({ id: db.nextId(), tenant, person_a_id, person_b_id });
  }
}

export function applyRelation(tenant: string, inviter: Person, person: Person, relation: Relation) {
  if (relation === "child") {
    addParentLink(tenant, inviter.id, person.id);
    const union = [...unionsFor(tenant, inviter.id)].reverse().find((u) => u.person_b_id !== null);
    if (union && union.person_b_id !== null) {
      const otherId = union.person_a_id === inviter.id ? union.person_b_id : union.person_a_id;
      addParentLink(tenant, otherId, person.id);
    }
  } else if (relation === "parent") {
    addParentLink(tenant, person.id, inviter.id);
    const sibs = siblingGroup(tenant, [inviter.id]);
    sibs.delete(inviter.id);
    for (const sid of sibs) addParentLink(tenant, person.id, sid);
  } else if (relation === "spouse") {
    const single = db.data.unions.find((u) => u.tenant === tenant && u.person_a_id === inviter.id && u.person_b_id === null);
    if (single) {
      single.person_b_id = person.id;
    } else {
      db.data.unions.push({
        id: db.nextId(),
        tenant,
        person_a_id: inviter.id,
        person_b_id: person.id,
        minor_children_count: 0,
      });
    }
  } else if (relation === "sibling") {
    const parents = parentsOf(tenant, inviter.id);
    for (const p of parents) addParentLink(tenant, p.id, person.id);
    if (parents.length === 0) linkSiblings(tenant, inviter.id, person.id);
  }
  db.save();
}

export function buildTree(tenant: string, root: Person, up = 2, down = 2) {
  let tops = siblingGroup(tenant, [root.id]);
  let climbed = 0;
  for (let i = 0; i < up; i++) {
    const parents = new Set(
      db.data.parentLinks.filter((l) => l.tenant === tenant && tops.has(l.child_id)).map((l) => l.parent_id)
    );
    if (parents.size === 0) break;
    tops = siblingGroup(tenant, [...parents]);
    climbed++;
  }

  const levels = new Map<number, number>();
  for (const id of tops) levels.set(id, 0);
  let frontier = new Set(tops);
  for (let depth = 1; depth <= climbed + down; depth++) {
    const kids = new Set(
      db.data.parentLinks.filter((l) => l.tenant === tenant && frontier.has(l.parent_id)).map((l) => l.child_id)
    );
    const next = new Set<number>();
    for (const k of kids) {
      if (!levels.has(k)) {
        levels.set(k, depth);
        next.add(k);
      }
    }
    frontier = next;
  }

  const ids = new Set(levels.keys());
  const unions = db.data.unions.filter(
    (u) => u.tenant === tenant && (ids.has(u.person_a_id) || (u.person_b_id !== null && ids.has(u.person_b_id)))
  );
  for (const u of unions) {
    ids.add(u.person_a_id);
    if (u.person_b_id !== null) ids.add(u.person_b_id);
  }

  const people = db.data.people
    .filter((p) => p.tenant === tenant && ids.has(p.id) && p.status !== "pending")
    .map((p) => ({
      id: p.id,
      name: p.full_name,
      gender: p.gender,
      status: p.status,
      is_deceased: p.is_deceased,
      level: levels.get(p.id) ?? 0,
    }));

  const activeIds = new Set(people.map((p) => p.id));
  const edges = db.data.parentLinks
    .filter((l) => l.tenant === tenant && activeIds.has(l.parent_id) && activeIds.has(l.child_id))
    .map((l) => ({ parent_id: l.parent_id, child_id: l.child_id }));

  return { root_id: root.id, people, edges, unions };
}
