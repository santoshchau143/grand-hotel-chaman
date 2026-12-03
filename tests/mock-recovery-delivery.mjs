import { appendFile } from "node:fs/promises";

const fetchOriginal = globalThis.fetch;
globalThis.fetch = async (input, options) => {
  const url = new URL(input instanceof Request ? input.url : input);
  const email = url.hostname === "api.resend.com";
  if (!email && url.hostname !== "api.twilio.com") return fetchOriginal(input, options);

  const payload = email ? JSON.parse(options.body) : new URLSearchParams(options.body);
  const body = email ? payload.text : payload.get("Body");
  const match = body.match(/code is (\d{6})[.] It expires in 5 minutes[.]$/);
  if (!match) throw new Error("OTP delivery payload did not match the five-minute code format.");
  await appendFile(process.env.RECOVERY_TEST_OUTBOX, JSON.stringify({
    channel: email ? "email" : "sms",
    destination: email ? payload.to[0] : payload.get("To"),
    code: match[1],
  }) + "\n");
  return Response.json({ accepted: true });
};

