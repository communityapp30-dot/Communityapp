import { Router } from "express";
import { db, Post, PostCategory, REACTION_SETS } from "../../config/db";
import { requireAdmin, requireAuth } from "../../middleware";
import { ApiError } from "../core/errors";
import { notify } from "../notifications/service";

export const feedRouter = Router();
feedRouter.use(requireAuth);

function serializePost(p: Post, userId: number) {
  const authorPerson = db.data.people.find((x) => x.tenant === p.tenant && x.user_id === p.author_id);
  const allowed = REACTION_SETS[p.category];
  const counts: Record<string, number> = {};
  for (const k of allowed) counts[k] = 0;
  let myReaction: string | null = null;
  for (const r of db.data.reactions) {
    if (r.post_id === p.id) {
      counts[r.kind] = (counts[r.kind] || 0) + 1;
      if (r.user_id === userId) myReaction = r.kind;
    }
  }
  return {
    id: p.id,
    category: p.category,
    title: p.title,
    body: p.body,
    pinned: p.pinned,
    created_at: p.created_at,
    author: { id: p.author_id, name: authorPerson?.full_name || null },
    reaction_set: allowed,
    reactions: counts,
    my_reaction: myReaction,
  };
}

feedRouter.get("/", (req, res) => {
  const cat = String(req.query.category || "") as PostCategory;
  const limit = Math.min(Number(req.query.limit || 20), 100);
  const offset = Number(req.query.offset || 0);
  let rows = db.data.posts.filter((p) => p.tenant === req.tenant.schema_name);
  if (cat && cat in REACTION_SETS) rows = rows.filter((p) => p.category === cat);
  rows.sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.created_at.localeCompare(a.created_at) || b.id - a.id);
  res.json({ count: rows.length, results: rows.slice(offset, offset + limit).map((p) => serializePost(p, req.user!.id)) });
});

feedRouter.post("/", requireAdmin, (req, res, next) => {
  const category = req.body?.category as PostCategory;
  const title = String(req.body?.title || "").trim().slice(0, 200);
  const body = String(req.body?.body || "").trim();
  const pinned = Boolean(req.body?.pinned);
  const shouldNotify = req.body?.notify !== false;
  if (!(category in REACTION_SETS) || !title || !body) {
    return next(new ApiError("invalid_post", "Valid category, title, and body are required."));
  }
  const post: Post = {
    id: db.nextId(),
    tenant: req.tenant.schema_name,
    author_id: req.user!.id,
    category,
    title,
    body,
    pinned,
    created_at: new Date().toISOString(),
  };
  db.data.posts.push(post);
  if (shouldNotify) {
    for (const p of db.data.people.filter((x) => x.tenant === req.tenant.schema_name && x.status === "active" && x.user_id !== req.user!.id)) {
      notify(req.tenant.schema_name, p.id, "post", `Admin posted: ${post.title}`, { post_id: post.id });
    }
  }
  db.save();
  res.status(201).json(serializePost(post, req.user!.id));
});

feedRouter.patch("/:id/", requireAdmin, (req, res, next) => {
  const post = db.data.posts.find((p) => p.tenant === req.tenant.schema_name && p.id === Number(req.params.id));
  if (!post) return next(new ApiError("not_found", "Post not found.", 404));
  if (typeof req.body?.title === "string") post.title = req.body.title.slice(0, 200);
  if (typeof req.body?.body === "string") post.body = req.body.body;
  if (typeof req.body?.pinned === "boolean") post.pinned = req.body.pinned;
  db.save();
  res.json(serializePost(post, req.user!.id));
});

feedRouter.delete("/:id/", requireAdmin, (req, res, next) => {
  const idx = db.data.posts.findIndex((p) => p.tenant === req.tenant.schema_name && p.id === Number(req.params.id));
  if (idx === -1) return next(new ApiError("not_found", "Post not found.", 404));
  db.data.posts.splice(idx, 1);
  db.save();
  res.status(204).send();
});

feedRouter.post("/:id/react/", (req, res, next) => {
  const post = db.data.posts.find((p) => p.tenant === req.tenant.schema_name && p.id === Number(req.params.id));
  if (!post) return next(new ApiError("not_found", "Post not found.", 404));
  const kind = String(req.body?.kind || "");
  if (!REACTION_SETS[post.category].includes(kind)) {
    return next(new ApiError("invalid_reaction", "Reaction not allowed for this post category."));
  }
  const existing = db.data.reactions.find((r) => r.post_id === post.id && r.user_id === req.user!.id);
  if (existing) existing.kind = kind;
  else {
    db.data.reactions.push({
      id: db.nextId(),
      tenant: req.tenant.schema_name,
      post_id: post.id,
      user_id: req.user!.id,
      kind,
      created_at: new Date().toISOString(),
    });
  }
  db.save();
  res.json(serializePost(post, req.user!.id));
});

feedRouter.get("/:id/reactions/", requireAdmin, (req, res, next) => {
  const post = db.data.posts.find((p) => p.tenant === req.tenant.schema_name && p.id === Number(req.params.id));
  if (!post) return next(new ApiError("not_found", "Post not found.", 404));
  const rows = db.data.reactions
    .filter((r) => r.post_id === post.id)
    .map((r) => {
      const p = db.data.people.find((x) => x.user_id === r.user_id);
      return { user_id: r.user_id, name: p?.full_name || null, kind: r.kind };
    });
  res.json(rows);
});
