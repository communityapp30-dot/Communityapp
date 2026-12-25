import jwt, { SignOptions } from "jsonwebtoken";
import { env } from "../../config/env";
import { User } from "../../config/db";

export interface TokenPayload {
  user_id: number;
  tenant: string;
  role: string;
  token_type: "access" | "refresh";
}

export function tokensFor(user: User): { access: string; refresh: string } {
  const access = jwt.sign(
    { user_id: user.id, tenant: user.tenant, role: user.role, token_type: "access" } as TokenPayload,
    env.SECRET_KEY,
    { expiresIn: env.JWT_ACCESS_TTL as SignOptions["expiresIn"] }
  );
  const refresh = jwt.sign(
    { user_id: user.id, tenant: user.tenant, role: user.role, token_type: "refresh" } as TokenPayload,
    env.SECRET_KEY,
    { expiresIn: env.JWT_REFRESH_TTL as SignOptions["expiresIn"] }
  );
  return { access, refresh };
}

export function verifyToken(raw: string): TokenPayload {
  return jwt.verify(raw, env.SECRET_KEY) as TokenPayload;
}
