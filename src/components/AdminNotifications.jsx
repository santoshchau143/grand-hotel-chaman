"use client";

import Link from "next/link";
import { Bell } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { requestJSON } from "@/lib/client";

const endpoint = "/api/admin/notifications";
export default function AdminNotifications() {
  const panel = useRef(null);
  const [notifications, setNotifications] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const events = new EventSource(endpoint + "?stream=1");
    events.onmessage = (event) => {
      setNotifications(JSON.parse(event.data));
      setLoadError("");
    };
    events.onerror = () => setLoadError(events.readyState === EventSource.CLOSED
      ? "Could not connect to notifications. Refresh the dashboard to try again."
      : "Reconnecting to notifications…");
    return () => events.close();
  }, []);

  async function markRead({ id, type }) {
    setSaving(true);
    setActionError("");
    try {
      await requestJSON(endpoint, { id, type }, "PATCH");
    } catch (error) {
      setActionError(error.message);
    } finally {
      setSaving(false);
    }
  }

  const count = notifications?.items.length ?? 0;
  const badge = notifications?.hasMore ? "20+" : count;

  return <details className="admin-notifications" ref={panel}>
    <summary className="button button-light" aria-label="Notifications">
      <Bell size={19} aria-hidden="true" />
      <span className="sr-only" role="status">{notifications ? `${badge} unread notifications` : ""}</span>
      {count > 0 && <span className="admin-notification-count" aria-hidden="true">{badge}</span>}
    </summary>
    <div className="admin-notification-panel">
      <strong>Notifications</strong>
      {loadError && <p role="status">{loadError}</p>}
      {actionError && <p role="alert">{actionError}</p>}
      {!notifications && !loadError && <p role="status">Loading notifications…</p>}
      {notifications && !count && !loadError && <p>No unread notifications.</p>}
      {count > 0 && <ul>
        {notifications.items.map((item) => <li key={item.type + item.id}>
          <Link className="text-link" href={item.type === "booking" ? "/admin/bookings" : "/admin/enquiries"} onClick={() => { panel.current.open = false; }}>
            {item.title}
          </Link>
          <p>{item.description}</p>
          <button className="button button-outline button-small" type="button" disabled={saving} onClick={() => markRead(item)}>Mark as read</button>
        </li>)}
      </ul>}
    </div>
  </details>;
}
