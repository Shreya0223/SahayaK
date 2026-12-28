import { useState } from 'react'
import { Mail, MapPin, Phone, Send } from 'lucide-react'
import { useSeo } from '@/ui/useSeo'
import Breadcrumbs from '@/ui/Breadcrumbs'

export default function Contact() {
  useSeo({ title: 'Contact & Partnership Enquiry', description: 'Get in touch with SahayaK for partnerships, support or general enquiries.', path: '/contact' })
  const [sent, setSent] = useState(false)
  const [form, setForm] = useState({ name: '', email: '', org: '', type: 'partnership', message: '' })

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    setSent(true)
  }

  return (
    <div className="container-p max-w-5xl py-10">
      <Breadcrumbs items={[{ label: 'Contact' }]} />
      <h1 className="mt-4 font-display text-2xl font-extrabold leading-tight tracking-tight text-pine-900 sm:text-3xl">Contact & Partnership Enquiry</h1>
      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-pine-900/60">Reach out for collaborations, support or general questions.</p>

      <div className="mt-8 grid gap-6 lg:grid-cols-3">
        <div className="space-y-4">
          {[
            { icon: Mail, label: 'Email', value: 'hello@sahayak.org' },
            { icon: Phone, label: 'Phone', value: '+91 00000 00000' },
            { icon: MapPin, label: 'Office', value: 'Ranchi Rural Hub, Jharkhand' },
          ].map(({ icon: Icon, label, value }) => (
            <div key={label} className="card flex items-center gap-3 p-4">
              <Icon size={18} className="text-pine-700" />
              <div>
                <div className="text-[11px] font-bold uppercase text-pine-900/40">{label}</div>
                <div className="text-sm font-semibold text-ink">{value}</div>
              </div>
            </div>
          ))}
        </div>

        <form onSubmit={submit} className="card p-6 lg:col-span-2 space-y-4">
          {sent ? (
            <div className="text-center py-10">
              <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-pine-800 text-paper"><Send size={20} /></div>
              <h2 className="mt-3 font-bold text-ink">Enquiry received</h2>
              <p className="mt-1 text-sm text-pine-900/60">We'll get back to you within 2 working days.</p>
            </div>
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="label">Name</label>
                  <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
                </div>
                <div>
                  <label className="label">Email</label>
                  <input type="email" className="input" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="label">Organisation</label>
                  <input className="input" value={form.org} onChange={(e) => setForm({ ...form, org: e.target.value })} />
                </div>
                <div>
                  <label className="label">Enquiry type</label>
                  <select className="input" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                    <option value="partnership">Partnership</option>
                    <option value="support">Support</option>
                    <option value="media">Media</option>
                    <option value="other">Other</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="label">Message</label>
                <textarea className="input min-h-32" value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} required />
              </div>
              <button type="submit" className="btn-primary px-5 py-3"><Send size={16} /> Send enquiry</button>
            </>
          )}
        </form>
      </div>
    </div>
  )
}