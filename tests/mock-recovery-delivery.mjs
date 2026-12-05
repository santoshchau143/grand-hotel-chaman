import { appendFile } from "node:fs/promises";
import assert from "node:assert/strict";
import nodemailer from "nodemailer";

async function capture(channel, destination, body) {
  const match = body.match(/code is (\d{6})[.] It expires in 5 minutes[.]$/);
  if (!match) throw new Error("OTP delivery payload did not match the five-minute code format.");
  await appendFile(process.env.RECOVERY_TEST_OUTBOX, JSON.stringify({
    channel, destination, code: match[1],
  }) + "\n");
}

nodemailer.createTransport = (options) => {
  assert.equal(options.host, "smtp.gmail.com");
  assert.equal(options.port, 465);
  assert.equal(options.secure, true);
  assert.equal(options.auth.user, process.env.GMAIL_SMTP_USER);
  assert.equal(options.auth.pass, process.env.GMAIL_SMTP_APP_PASSWORD.replace(/\s/g, ""));
  return {
    async sendMail(message) {
      assert.equal(message.from.address, options.auth.user);
      await capture("email", message.to, message.text);
      return { accepted: [message.to] };
    },
  };
};

const fetchOriginal = globalThis.fetch;
globalThis.fetch = async (input, options) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.hostname !== "api.twilio.com") return fetchOriginal(input, options);

  const payload = new URLSearchParams(options.body);
  assert.equal(payload.get("MessagingServiceSid"), process.env.TWILIO_MESSAGING_SERVICE_SID);
  if (payload.get("To") === process.env.RECOVERY_TEST_OUTAGE_PHONE) return Response.json({ code: 20500 }, { status: 503 });
  await capture("sms", payload.get("To"), payload.get("Body"));
  return Response.json({ sid: "SM" + "1".repeat(32), status: "queued" }, { status: 201 });
};

