import dotenv from "dotenv";

dotenv.config();

export const env = {
  PORT: Number(process.env.PORT || 8000),
  SECRET_KEY: process.env.SECRET_KEY || "dev-insecure-change-me",
  JWT_ACCESS_TTL: process.env.JWT_ACCESS_TTL || "30m",
  JWT_REFRESH_TTL: process.env.JWT_REFRESH_TTL || "30d",
  DATA_FILE: process.env.DATA_FILE || "data/db.json",
  OTP_TTL_SECONDS: 300,
  OTP_MAX_ATTEMPTS: 5,
  OTP_MAX_PER_HOUR: 5,
  INVITE_TTL_DAYS: 7,
  INVITE_DAILY_QUOTA: 10,
  MIN_AGE: 18,
  MAX_TREE_PEOPLE: 300,
  MAX_MINOR_CHILDREN: 30,
  APP_DOWNLOAD_URL: process.env.APP_DOWNLOAD_URL || "",
  BOOTSTRAP_NAME: process.env.BOOTSTRAP_NAME || "Test Samaj",
  BOOTSTRAP_SCHEMA: process.env.BOOTSTRAP_SCHEMA || "community",
  BOOTSTRAP_DOMAIN: process.env.BOOTSTRAP_DOMAIN || "localhost",
  BOOTSTRAP_ADMIN_NAME: process.env.BOOTSTRAP_ADMIN_NAME || "Asha Admin",
  BOOTSTRAP_ADMIN_PHONE: process.env.BOOTSTRAP_ADMIN_PHONE || "9800000001",
};
