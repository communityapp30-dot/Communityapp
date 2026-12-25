import { Community, db, User } from "../../config/db";
import { env } from "../../config/env";
import { normalizePhone } from "../core/phone";

export function createCommunityAdmin(tenant: string, phone: string, name: string): User {
  const now = new Date().toISOString();
  const user: User = {
    id: db.nextId(),
    tenant,
    phone,
    role: "admin",
    date_of_birth: null,
    is_active: true,
    joined_at: now,
  };
  db.data.users.push(user);
  db.data.people.push({
    id: db.nextId(),
    tenant,
    full_name: name,
    gender: "",
    is_deceased: false,
    status: "active",
    user_id: user.id,
    city: "",
    profession: "",
    bio: "",
    created_by_id: null,
    created_at: now,
  });
  db.save();
  return user;
}

export function provisionCommunity(params: {
  name: string;
  schema: string;
  domain: string;
  adminPhone: string;
  adminName: string;
  category?: string;
}): Community {
  const existing = db.data.communities.find((c) => c.schema_name === params.schema);
  if (existing) return existing;

  const community: Community = {
    id: db.nextId(),
    schema_name: params.schema,
    domain: params.domain,
    name: params.name,
    app_name: params.name,
    category: params.category || "",
    brand_primary_color: "#8B2342",
    modules: { feed: true, directory: true, tree: true, matrimony: false },
    require_approval: false,
    invite_daily_quota: env.INVITE_DAILY_QUOTA,
    created_at: new Date().toISOString(),
  };
  db.data.communities.push(community);
  createCommunityAdmin(community.schema_name, normalizePhone(params.adminPhone), params.adminName);
  db.save();
  return community;
}

export function bootstrapFromEnv(): void {
  if (db.data.communities.some((c) => c.schema_name === env.BOOTSTRAP_SCHEMA)) return;
  const c = provisionCommunity({
    name: env.BOOTSTRAP_NAME,
    schema: env.BOOTSTRAP_SCHEMA,
    domain: env.BOOTSTRAP_DOMAIN,
    adminPhone: env.BOOTSTRAP_ADMIN_PHONE,
    adminName: env.BOOTSTRAP_ADMIN_NAME,
  });
  console.log(`Bootstrapped community "${c.name}" (admin: ${normalizePhone(env.BOOTSTRAP_ADMIN_PHONE)})`);
}
