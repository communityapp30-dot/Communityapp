import cors from "cors";
import express from "express";
import { errorHandler, tenantMiddleware } from "./middleware";
import { accountsRouter, tokenRefreshHandler } from "./modules/accounts/routes";
import { adminRouter } from "./modules/admin/routes";
import { feedRouter } from "./modules/feed/routes";
import { invitesRouter } from "./modules/invites/routes";
import { membersRouter } from "./modules/members/routes";
import { notificationsRouter } from "./modules/notifications/routes";

export const app = express();

app.use(cors());
app.use(express.json());
app.use(tenantMiddleware);

app.get("/health/", (_req, res) => {
  res.json({ status: "ok" });
});

app.get("/api/community/", (req, res) => {
  const c = req.tenant;
  res.json({
    name: c.name,
    app_name: c.app_name || c.name,
    brand_primary_color: c.brand_primary_color,
    modules: c.modules,
    registration: "invite_only",
  });
});

app.use("/api/auth/", accountsRouter);
app.post("/api/token/refresh/", tokenRefreshHandler);
app.use("/api/invites/", invitesRouter);
app.use("/api/", membersRouter);
app.use("/api/admin/", adminRouter);
app.use("/api/feed/", feedRouter);
app.use("/api/notifications/", notificationsRouter);

app.use(errorHandler);
