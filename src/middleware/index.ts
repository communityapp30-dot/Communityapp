import { NextFunction, Request, Response } from "express";
import { Community, db, User } from "../config/db";
import { verifyToken } from "../modules/core/auth";
import { ApiError } from "../modules/core/errors";

declare global {
  namespace Express {
    interface Request {
      tenant: Community;
      user?: User;
    }
  }
}

export function tenantMiddleware(req: Request, _res: Response, next: NextFunction) {
  const host = (req.hostname || "").toLowerCase();
  const community =
    db.data.communities.find((c) => c.domain.toLowerCase() === host) ||
    db.data.communities[0];
  if (!community) {
    return next(new ApiError("no_community", "No community configured.", 500));
  }
  req.tenant = community;
  next();
}

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization || "";
  if (!header.startsWith("Bearer ")) {
    return next(new ApiError("not_authenticated", "Authentication credentials were not provided.", 401));
  }
  const token = header.slice(7);
  try {
    const payload = verifyToken(token);
    if (payload.token_type !== "access" || payload.tenant !== req.tenant.schema_name) {
      return next(new ApiError("invalid_token", "This token belongs to a different community.", 401));
    }
    const user = db.data.users.find((u) => u.id === payload.user_id && u.tenant === req.tenant.schema_name);
    if (!user || !user.is_active) {
      return next(new ApiError("account_disabled", "Account is inactive or not found.", 401));
    }
    req.user = user;
    next();
  } catch {
    return next(new ApiError("invalid_token", "Token is invalid or expired.", 401));
  }
}

export function requireAdmin(req: Request, _res: Response, next: NextFunction) {
  if (!req.user || req.user.role !== "admin") {
    return next(new ApiError("permission_denied", "Admin access required.", 403));
  }
  next();
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ApiError) {
    res.status(err.statusCode).json({ code: err.code, detail: err.message });
    return;
  }
  console.error(err);
  res.status(500).json({ code: "internal_error", detail: "Internal server error." });
}
