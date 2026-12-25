export interface SMSMessage {
  phone: string;
  message: string;
  created_at: string;
}

export const outbox: SMSMessage[] = [];

export function sendSms(phone: string, message: string): void {
  outbox.push({ phone, message, created_at: new Date().toISOString() });
  console.log(`[SMS to ${phone}] ${message}`);
}
