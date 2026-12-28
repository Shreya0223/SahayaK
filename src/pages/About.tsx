import { Link } from 'react-router-dom'
import { ArrowRight, CheckCircle2, HelpCircle, Shield, Sparkles, Users } from 'lucide-react'
import { useSeo } from '@/ui/useSeo'
import Breadcrumbs from '@/ui/Breadcrumbs'

const FAQS = [
  { q: 'What is SahayaK?', a: 'SahayaK is an AI-assisted platform that turns real societal problems reported by citizens into validated, collaborative solutions built by students, guided by experts, and tested by communities.' },
  { q: 'Who can use SahayaK?', a: 'Citizens, farmers, health workers, students, faculty mentors, NGOs, government bodies and industry partners. Each role has a tailored dashboard.' },
  { q: 'How is a problem reported?', a: 'Anyone can submit a challenge in plain words or voice, with optional photos. AI classifies the domain, priority and required skills within minutes.' },
  { q: 'How are students matched to problems?', a: 'Matching is skill-based, not branch-based: required expertise is inferred from the problem, and students with complementary skills are recommended.' },
  { q: 'Are healthcare problems handled safely?', a: 'Yes. Healthcare challenges are flagged sensitive; no patient-identifiable data is collected, contact details are hidden from students, and privileged actions are audit-logged.' },
  { q: 'How is impact measured?', a: 'Impact is counted only after community validation — technical success alone does not count as social impact.' },
]

const TEAM = [
  { role: 'Product & Research', desc: 'Problem framing, field research and impact measurement.' },
  { role: 'Engineering', desc: 'Platform, AI challenge intelligence and matching engine.' },
  { role: 'Field & Partnerships', desc: 'NGO, university and government onboarding across rural hubs.' },
  { role: 'Validation Network', desc: 'Faculty mentors and domain experts who review solutions.' },
]

export default function About() {
  useSeo({ title: 'About SahayaK', description: 'Learn how SahayaK turns real societal problems into validated, collaborative solutions across agriculture and healthcare.', path: '/about' })
  return (
    <div className="container-p max-w-5xl py-10">
      <Breadcrumbs items={[{ label: 'About' }]} />
      <section className="mt-6">
        <h1 className="font-display text-2xl font-extrabold leading-tight tracking-tight text-pine-900 sm:text-3xl">About SahayaK</h1>
        <p className="mt-3 max-w-3xl text-[15px] leading-relaxed text-pine-900/65">
          SahayaK is an AI-powered societal challenge crowdsourcing and collaborative problem-solving platform connecting
          citizens, universities, students, NGOs, government organisations and industry partners. It does not collect complaints —
          it builds validated solutions, from problem to measurable impact.
        </p>
      </section>

      <section className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { icon: Sparkles, title: 'AI Understanding', desc: 'Classifies domain, priority and required skills.' },
          { icon: Users, title: 'Skill Matching', desc: 'Complementary students matched to each challenge.' },
          { icon: CheckCircle2, title: 'Validation', desc: 'Experts and communities validate solutions.' },
          { icon: Shield, title: 'Privacy First', desc: 'Sensitive data protected by design.' },
        ].map(({ icon: Icon, title, desc }) => (
          <div key={title} className="card p-5">
            <Icon size={20} className="text-pine-700" />
            <h3 className="mt-3 font-bold text-ink">{title}</h3>
            <p className="mt-1 text-sm text-pine-900/60">{desc}</p>
          </div>
        ))}
      </section>

      <section className="mt-12">
        <h2 className="font-display text-2xl font-extrabold text-pine-900">Professional team</h2>
        <p className="mt-1 text-sm text-pine-900/60">A multidisciplinary team building the platform with field partners.</p>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          {TEAM.map((t) => (
            <div key={t.role} className="card p-5">
              <h3 className="font-bold text-ink">{t.role}</h3>
              <p className="mt-1 text-sm text-pine-900/60">{t.desc}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mt-12">
        <h2 className="font-display text-2xl font-extrabold text-pine-900 flex items-center gap-2">
          <HelpCircle size={22} className="text-pine-700" /> Frequently asked questions
        </h2>
        <div className="mt-5 space-y-3">
          {FAQS.map((f) => (
            <details key={f.q} className="card group p-5">
              <summary className="cursor-pointer list-none font-bold text-ink flex items-center justify-between">
                {f.q}
                <ArrowRight size={14} className="text-pine-900/40 transition-transform group-open:rotate-90" />
              </summary>
              <p className="mt-3 text-sm leading-relaxed text-pine-900/65">{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="mt-12 card p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-extrabold text-pine-900">Ready to make an impact?</h2>
          <p className="mt-1 text-sm text-pine-900/60">Report a challenge or explore active ones.</p>
        </div>
        <div className="flex gap-3">
          <Link to="/report" className="btn-primary px-5 py-3">Report a Challenge</Link>
          <Link to="/discover" className="btn-secondary px-5 py-3">Explore Challenges</Link>
        </div>
      </section>
    </div>
  )
}