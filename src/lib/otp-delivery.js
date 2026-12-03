export function recoveryChannels() {
  return {
    email: Boolean(process.env.RESEND_API_KEY && process.env.RECOVERY_EMAIL_FROM),
    sms: Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_MESSAGING_SERVICE_SID),
  };
}

export async function deliverCode(channel, recipient, code, purpose) {
  const message = "The Grand Hotel Chaman " + purpose + " code is " + code + ". It expires in 5 minutes.";
  const { RESEND_API_KEY, RECOVERY_EMAIL_FROM, TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_MESSAGING_SERVICE_SID } = process.env;
  const options = { method: "POST", signal: AbortSignal.timeout(8000), cache: "no-store" };

  const response = channel === "email"
    ? await fetch("https://api.resend.com/emails", {
      ...options,
      headers: { Authorization: "Bearer " + RESEND_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ from: RECOVERY_EMAIL_FROM, to: [recipient], subject: "Your hotel account code", text: message }),
    })
    : await fetch("https://api.twilio.com/2010-04-01/Accounts/" + TWILIO_ACCOUNT_SID + "/Messages.json", {
      ...options,
      headers: { Authorization: "Basic " + Buffer.from(TWILIO_ACCOUNT_SID + ":" + TWILIO_AUTH_TOKEN).toString("base64") },
      body: new URLSearchParams({ To: recipient, MessagingServiceSid: TWILIO_MESSAGING_SERVICE_SID, Body: message }),
    });

  if (!response.ok) throw new Error("OTP provider rejected the request (" + response.status + ").");
}
