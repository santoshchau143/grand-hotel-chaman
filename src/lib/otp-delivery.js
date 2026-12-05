import nodemailer from "nodemailer";

const emailSettings = {
  GMAIL_SMTP_USER: /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/,
  GMAIL_SMTP_APP_PASSWORD: /^[a-z0-9]{16}$/i,
};
const smsSettings = {
  TWILIO_ACCOUNT_SID: /^AC[a-f\d]{32}$/i,
  TWILIO_AUTH_TOKEN: /^[a-f\d]{32}$/i,
  TWILIO_MESSAGING_SERVICE_SID: /^MG[a-f\d]{32}$/i,
};
const smtpErrors = new Set(["EAUTH", "ECONNECTION", "ECONNREFUSED", "ECONNRESET", "EDNS", "EENVELOPE", "EMESSAGE", "ESOCKET", "ETIMEDOUT", "ETLS"]);
const acceptedSmsStatuses = new Set(["accepted", "queued", "sending", "sent", "delivered"]);
const reported = new Map();
let mailTransport;

function providerConfig(channel) {
  const config = {};
  const missing = [];
  const invalid = [];
  const settings = channel === "email" ? emailSettings : smsSettings;
  for (const [name, pattern] of Object.entries(settings)) {
    const value = process.env[name]?.trim();
    config[name] = name === "GMAIL_SMTP_APP_PASSWORD" ? value?.replace(/\s/g, "") : value;
    if (!config[name]) missing.push(name);
    else if (!pattern.test(config[name])) invalid.push(name);
  }
  if (!missing.length && !invalid.length) {
    reported.delete(channel);
    return config;
  }
  const state = JSON.stringify({ missing, invalid });
  if (reported.get(channel) !== state) {
    console.warn("[otp] provider configuration incomplete", { channel, missing, invalid });
    reported.set(channel, state);
  }
  return null;
}

export function recoveryChannels() {
  return { email: Boolean(providerConfig("email")), sms: Boolean(providerConfig("sms")) };
}

async function sendEmail(config, recipient, message, code, purpose) {
  const { GMAIL_SMTP_USER: user, GMAIL_SMTP_APP_PASSWORD: pass } = config;
  mailTransport ??= nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: { user, pass },
    connectionTimeout: 5000,
    greetingTimeout: 5000,
    socketTimeout: 8000,
  });
  const result = await mailTransport.sendMail({
    from: { name: "The Grand Hotel Chaman", address: user },
    to: recipient,
    subject: "Your hotel account code",
    text: message,
    html: `
      <div style="background:#f5f1e9;padding:24px;font-family:Arial,sans-serif;color:#211d18">
        <div style="max-width:480px;margin:auto;background:#fffaf2;padding:24px;border:1px solid #dfd3bd;border-radius:8px">
          <h1 style="font-family:Georgia,serif;font-size:26px;margin:0 0 20px">The Grand Hotel Chaman</h1>
          <p>Your ${purpose} code is</p>
          <p style="font-size:30px;font-weight:bold;letter-spacing:5px;margin:16px 0">${code}</p>
          <p>This code expires in 5 minutes. If you did not request it, you can ignore this email.</p>
        </div>
      </div>`,
  });
  return { accepted: result.accepted?.includes(recipient) === true };
}

async function sendSms(config, recipient, message) {
  const { TWILIO_ACCOUNT_SID: account, TWILIO_AUTH_TOKEN: token, TWILIO_MESSAGING_SERVICE_SID: service } = config;
  const response = await fetch("https://api.twilio.com/2010-04-01/Accounts/" + account + "/Messages.json", {
    method: "POST",
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
    headers: { Authorization: "Basic " + Buffer.from(account + ":" + token).toString("base64") },
    body: new URLSearchParams({ To: recipient, MessagingServiceSid: service, Body: message }),
  });
  const result = await response.json().catch(() => null);
  return {
    accepted: response.ok && /^SM[a-f\d]{32}$/i.test(result?.sid) && acceptedSmsStatuses.has(result?.status),
    status: response.status,
    providerCode: Number.isInteger(result?.error_code) ? result.error_code
      : Number.isInteger(result?.code) ? result.code : undefined,
  };
}

export async function deliverCode(channel, recipient, code, purpose, scope) {
  const config = providerConfig(channel);
  if (!config) throw new Error("OTP provider is unavailable.");
  const message = "The Grand Hotel Chaman " + purpose + " code is " + code + ". It expires in 5 minutes.";
  const details = { channel, purpose, scope };
  let result;
  try {
    result = channel === "email" ? await sendEmail(config, recipient, message, code, purpose) : await sendSms(config, recipient, message);
  } catch (error) {
    console.error("[otp] provider request failed", {
      ...details,
      code: smtpErrors.has(error.code) ? error.code : error.name === "TimeoutError" ? "ETIMEDOUT" : "transport_error",
      status: Number.isInteger(error.responseCode) ? error.responseCode : undefined,
    });
    throw Object.assign(new Error("OTP delivery failed."), { providerUnavailable: channel === "sms" });
  }
  if (!result.accepted) {
    console.error("[otp] provider did not accept message", { ...details, status: result.status, providerCode: result.providerCode });
    const providerUnavailable = channel === "sms" && ([401, 403].includes(result.status) || result.status >= 500);
    throw Object.assign(new Error("OTP delivery failed."), { providerUnavailable });
  }
}
