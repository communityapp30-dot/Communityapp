import { ApiError } from "./errors";

export function normalizePhone(raw: unknown): string {
  let digits = String(raw || "").replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("0")) {
    digits = digits.slice(1);
  }
  if (digits.length === 10) {
    digits = "91" + digits;
  }
  if (digits.length === 12 && digits.startsWith("91") && "6789".includes(digits[2])) {
    return "+" + digits;
  }
  throw new ApiError("invalid_phone", "Enter a valid 10-digit Indian mobile number.");
}
