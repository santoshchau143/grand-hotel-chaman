import RecoveryForm from "./RecoveryForm";

export default function RecoveryContacts({ account, channels, apiBase }) {
  const contacts = [
    { channel: "email", label: "email address", destination: account.email, verified: account.recoveryEmail, route: "recovery-email" },
    { channel: "sms", label: "mobile number", destination: account.phone ? "+91" + account.phone : "", verified: account.recoveryPhone, route: "recovery-phone" },
  ];
  return <section className="panel form-stack">
    <h2>Password recovery</h2>
    <p>Verify the contact you want to use if you forget your password.</p>
    {contacts.map(({ channel, label, destination, verified, route }) => (
      <div className="recovery-contact form-stack" key={channel}>
        <h3>{channel === "email" ? "Email" : "Mobile number"}</h3>
        {!destination ? <p className="muted">Add your {label} to your account first.</p>
          : verified === destination ? <p className="notice success">{destination} is verified.</p>
            : !channels[channel] ? <p className="notice">Verification by {channel === "email" ? "email" : "SMS"} is currently unavailable.</p>
              : <RecoveryForm endpoint={apiBase + "/" + route} label={label} destination={destination} />}
      </div>
    ))}
  </section>;
}
