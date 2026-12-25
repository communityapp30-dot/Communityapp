import fs from "fs";
import path from "path";
import { env } from "./env";

export type Role = "member" | "admin";
export type PersonStatus = "not_on_app" | "invited" | "active" | "pending" | "inactive";
export type Gender = "M" | "F" | "O" | "";
export type Relation = "parent" | "child" | "spouse" | "sibling" | "other";
export type InviteStatus = "sent" | "used" | "expired" | "revoked";
export type RelationState = "confirmed" | "pending_confirmation" | "disputed";
export type PostCategory = "news" | "event" | "notice" | "condolence";

export const REACTION_SETS: Record<PostCategory, string[]> = {
  news: ["like", "love", "celebrate"],
  event: ["like", "interested", "going"],
  notice: ["noted", "like"],
  condolence: ["respects", "prayers"],
};

export interface Community {
  id: number;
  schema_name: string;
  domain: string;
  name: string;
  app_name: string;
  category: string;
  brand_primary_color: string;
  modules: Record<string, boolean>;
  require_approval: boolean;
  invite_daily_quota: number;
  created_at: string;
}

export interface User {
  id: number;
  tenant: string;
  phone: string;
  role: Role;
  date_of_birth: string | null;
  is_active: boolean;
  joined_at: string;
}

export interface OTPCode {
  id: number;
  tenant: string;
  phone: string;
  code_hash: string;
  expires_at: string;
  attempts: number;
  consumed: boolean;
  created_at: string;
}

export interface Person {
  id: number;
  tenant: string;
  full_name: string;
  gender: Gender;
  is_deceased: boolean;
  status: PersonStatus;
  user_id: number | null;
  city: string;
  profession: string;
  bio: string;
  created_by_id: number | null;
  created_at: string;
}

export interface Union {
  id: number;
  tenant: string;
  person_a_id: number;
  person_b_id: number | null;
  minor_children_count: number;
}

export interface ParentOf {
  id: number;
  tenant: string;
  parent_id: number;
  child_id: number;
}

export interface SiblingOf {
  id: number;
  tenant: string;
  person_a_id: number;
  person_b_id: number;
}

export interface Invite {
  id: number;
  tenant: string;
  inviter_id: number;
  invitee_phone: string;
  invitee_name: string;
  proposed_relation: Relation;
  corrected_relation: Relation | "";
  relation_state: RelationState;
  target_person_id: number | null;
  resulting_person_id: number | null;
  adult_confirmed: boolean;
  code_hash: string;
  status: InviteStatus;
  expires_at: string;
  created_at: string;
  used_at: string | null;
}

export interface Post {
  id: number;
  tenant: string;
  author_id: number;
  category: PostCategory;
  title: string;
  body: string;
  pinned: boolean;
  created_at: string;
}

export interface Reaction {
  id: number;
  tenant: string;
  post_id: number;
  user_id: number;
  kind: string;
  created_at: string;
}

export interface Notification {
  id: number;
  tenant: string;
  person_id: number;
  kind: string;
  text: string;
  payload: Record<string, unknown>;
  created_at: string;
  read_at: string | null;
}

interface DatabaseSchema {
  seq: number;
  communities: Community[];
  users: User[];
  otps: OTPCode[];
  people: Person[];
  unions: Union[];
  parentLinks: ParentOf[];
  siblingLinks: SiblingOf[];
  invites: Invite[];
  posts: Post[];
  reactions: Reaction[];
  notifications: Notification[];
}

const emptyDb = (): DatabaseSchema => ({
  seq: 1,
  communities: [],
  users: [],
  otps: [],
  people: [],
  unions: [],
  parentLinks: [],
  siblingLinks: [],
  invites: [],
  posts: [],
  reactions: [],
  notifications: [],
});

const dataPath = path.resolve(process.cwd(), env.DATA_FILE);

class JsonDB {
  data: DatabaseSchema = emptyDb();

  constructor() {
    this.load();
  }

  load() {
    if (fs.existsSync(dataPath)) {
      const raw = fs.readFileSync(dataPath, "utf-8");
      this.data = { ...emptyDb(), ...JSON.parse(raw) };
    }
  }

  save() {
    const dir = path.dirname(dataPath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(dataPath, JSON.stringify(this.data, null, 2), "utf-8");
  }

  nextId(): number {
    const id = this.data.seq++;
    return id;
  }
}

export const db = new JsonDB();
