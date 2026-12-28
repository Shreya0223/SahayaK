import { useState } from 'react'
import { Building2, CheckCircle2, GraduationCap, Handshake } from 'lucide-react'
import { useSeo } from '@/ui/useSeo'
import Breadcrumbs from '@/ui/Breadcrumbs'

const TYPES = [
  { id: 'university', label: 'University / College', icon: GraduationCap },
  { id: 'ngo', label: 'NGO', icon: Handshake },
  { id: 'industry', label: 'Industry / Corporate', icon: Building2 },
]

export default function Partners() {
  useSeo({ title: 'Partner Registration', description: 'Register your university, NGO or industry as a SahayaK partner.', path: '/partners' })
  const [type, setType] = useState('university')
  const [done, setDone] = useState(false)
  const [form, setForm] = useState({ org: '', contact: '', email: '', phone: '', location: '', desc: '' })

  return (
    <div className="container-p max-w-4xl py-10">
      <Breadcrumbs items={[{ label: 'Partners' }]} />
      <h1 className="mt-4 font-display text-2xl font-extrabold leading-tight tracking-tight text-pine-900 sm:text-3xl">Partner with SahayaK</h1>
      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-pine-900/60">Register your organisation to collaborate on real-world challenges.</p>

      <div className="mt-6 flex flex-wrap gap-3">
        {TYPES.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => setType(id)}
            className={`flex items-center gap-2 rounded-2xl border px-4 py-3 text-sm font-bold transition ${type === id ? 'border-pine-700 bg-pine-100 text-pine-900 ring-1 ring-pine-700' : 'border-pine-900/15 text-pine-900/60 hover:border-pine-500'}`}
          >
            <Icon size={16} /> {label}
          </button>
        ))}
      </div>

      {done ? (
        <div className="card mt-8 p-10 text-center">
          <CheckCircle2 size={40} className="mx-auto text-pine-700" />
          <h2 className="mt-3 font-display text-2xl font-extrabold text-pine-900">Registration submitted</h2>
          <p className="mt-1 text-sm text-pine-900/60">Our partnerships team will review and reach out within 5 working days.</p>
        </div>
      ) : (
        <form
          onSubmit={(e) => { e.preventDefault(); setDone(true) }}
          className="card mt-8 space-y-4 p-6"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label">Organisation name</label>
              <input className="input" value={form.org} onChange={(e) => setForm({ ...form, org: e.target.value })} required />
            </div>
            <div>
              <label className="label">Primary contact</label>
              <input className="input" value={form.contact} onChange={(e) => setForm({ ...form, contact: e.target.value })} required />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label">Email</label>
              <input type="email" className="input" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
            </div>
            <div>
              <label className="label">Phone</label>
              <input className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </div>
          </div>
          <div>
            <label className="label">Location</label>
            <input className="input" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} />
          </div>
          <div>
            <label className="label">How would you like to contribute?</label>
            <textarea className="input min-h-24" value={form.desc} onChange={(e) => setForm({ ...form, desc: e.target.value })} />
          </div>
          <button type="submit" className="btn-primary px-5 py-3">Register as partner</button>
        </form>
      )}
    </div>
  )
}