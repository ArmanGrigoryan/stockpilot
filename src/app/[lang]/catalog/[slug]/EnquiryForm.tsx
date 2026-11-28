"use client";

import { useActionState } from "react";
import { submitEnquiry, type EnquiryState } from "./actions";

type Dict = { option: string; qty: string; name: string; email: string; message: string; submit: string; submitting: string; errors: Record<string, string> };

export function EnquiryForm({ lang, d, variants }: { lang: string; slug: string; d: Dict; variants: { id: string; label: string }[] }) {
  const [state, action, pending] = useActionState<EnquiryState, FormData>(submitEnquiry.bind(null, lang), null);
  const msg = state?.error ? (d.errors.generic) : null;
  return (
    <form action={action} className="card mt-4 grid gap-4 md:grid-cols-2">
      <div>
        <label className="label" htmlFor="variant">{d.option}</label>
        <select id="variant" name="variant" className="field">{variants.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}</select>
      </div>
      <div><label className="label" htmlFor="qty">{d.qty}</label><input id="qty" name="qty" type="number" min={1} max={1000} step={1} defaultValue={1} className="field" required /></div>
      <div><label className="label" htmlFor="name">{d.name}</label><input id="name" name="name" autoComplete="name" className="field" required minLength={2} maxLength={80} /></div>
      <div><label className="label" htmlFor="email">{d.email}</label><input id="email" name="email" type="email" autoComplete="email" className="field" required maxLength={120} /></div>
      <div className="md:col-span-2"><label className="label" htmlFor="message">{d.message}</label><textarea id="message" name="message" rows={3} className="field" maxLength={500} /></div>
      {msg && <p className="err md:col-span-2" role="alert">{msg}</p>}
      <button className="btn w-fit" disabled={pending}>{pending ? d.submitting : d.submit}</button>
    </form>
  );
}
