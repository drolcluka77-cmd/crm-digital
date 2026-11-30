"use client";

import { useState, useTransition } from "react";
import { connectCalendlyAction } from "./actions";

export default function CalendlyCard(props: {
  token: boolean;
  secret: boolean;
  status: { email?: string; ours: boolean } | null;
  error: string | null;
}) {
  const [msg, setMsg] = useState<{ ok?: string; err?: string } | null>(null);
  const [pending, start] = useTransition();
  const connected = props.status?.ours;
  return (
    <div className="card p-6 mt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-lg font-semibold">Calendly</div>
          <p className="text-sm text-black/55 mt-1 max-w-2xl">
            Ko stranka rezervira sestanek, ga CRM vpiše k stranki (status, termin, Google Meet), obvesti prodajalca in tebe ter pripravi celovito AI
            analizo. Prestavitve in odpovedi se posodobijo same. Velja tudi za razgovore s kandidati.
          </p>
        </div>
        <span className={`text-sm font-semibold ${connected ? "text-emerald-700" : "text-black/45"}`}>
          {connected ? `● Povezano${props.status?.email ? ` (${props.status.email})` : ""}` : "○ Ni povezano"}
        </span>
      </div>
      <ul className="mt-3 text-sm space-y-1">
        <li className={props.token ? "text-emerald-700" : "text-rose-700"}>{props.token ? "✓" : "✗"} CALENDLY_TOKEN v Railway</li>
        <li className={props.secret ? "text-emerald-700" : "text-rose-700"}>{props.secret ? "✓" : "✗"} BOOKING_WEBHOOK_SECRET v Railway</li>
      </ul>
      {props.error && <p className="mt-2 text-sm text-rose-700">{props.error}</p>}
      <div className="mt-4 flex items-center gap-3">
        <button
          type="button"
          className="btn-primary"
          disabled={pending || !props.token || !props.secret}
          onClick={() =>
            start(async () => {
              const r = await connectCalendlyAction();
              setMsg(r.error ? { err: r.error } : { ok: r.success });
            })
          }
        >
          {pending ? "Povezujem …" : connected ? "Poveži znova" : "Poveži Calendly"}
        </button>
        {msg?.ok && <span className="text-sm text-emerald-700">{msg.ok}</span>}
        {msg?.err && <span className="text-sm text-rose-700">{msg.err}</span>}
      </div>
    </div>
  );
}
