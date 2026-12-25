import { app } from "./app";
import { env } from "./config/env";
import { bootstrapFromEnv } from "./modules/tenants/service";

bootstrapFromEnv();

app.listen(env.PORT, () => {
  console.log(`Community Hub TS server running at http://localhost:${env.PORT}`);
});
