"use client";

import { useState, useTransition } from "react";
import { addStaffNote } from "../actions";

export default function StaffNote({ customerId, sellerName }: { customerId: string; sellerName: string }) {
  const [body, setBody] = useState("");
  const [msg, setMsg] = useState<{ ok?: string; err?: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="card p-5">
      <div className="section-title mb-2">Opomba za {sellerName}</div>
      <textarea
        className="input min-h-[80px]"
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder="Npr. pogledal sem analizo, na sestanku poudari Google profil in ocene …"
      />
      <div className="mt-2 flex items-center gap-3">
        <button
          type="button"
          className="btn-primary"
          disabled={pending || !body.trim()}
          onClick={() =>
            start(async () => {
              const r = await addStaffNote(customerId, body);
              setMsg(r.error ? { err: r.error } : { ok: r.success });
              if (!r.error) setBody("");
            })
          }
        >
          {pending ? "Shranjujem …" : "Dodaj opombo"}
        </button>
        {msg?.ok && <span className="text-sm text-emerald-700">{msg.ok}</span>}
        {msg?.err && <span className="text-sm text-rose-700">{msg.err}</span>}
      </div>
    </div>
  );
}
