import { Link } from 'react-router-dom'
import { GraduationCap, HeartPulse, Users2, Wheat } from 'lucide-react'
import { useStore } from '@/data/store'
import { Avatar, Bar, PageHeader } from '@/ui/common'

export default function Teams() {
  const projects = useStore((s) => s.projects)
  const problems = useStore((s) => s.problems)
  const users = useStore((s) => s.users)

  return (
    <div className="container-p max-w-6xl py-8">
      <PageHeader
        icon={Users2}
        eyebrow="Collaboration"
        title="Teams"
        subtitle="Multidisciplinary teams formed around problems — branch diversity that follows the required skills"
      />
      <div className="mt-6 grid gap-4 md:grid-cols-2">
        {projects.map((prj) => {
          const prob = problems.find((x) => x.id === prj.problemId)
          const team = users.filter((u) => prj.team.includes(u.id))
          const mentor = users.find((u) => u.id === prj.mentorId)
          const branches = [...new Set(team.map((t) => t.branch?.split(' ')[0] ?? t.title))]
          const DomainIcon = prob?.domain === 'agri' ? Wheat : HeartPulse
          return (
            <div key={prj.id} className="card p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Link to={`/project/${prj.id}`} className="text-base font-extrabold text-ink hover:text-pine-700">{prj.name}</Link>
                <span className="chip bg-pine-900/5 text-pine-900/70">{prj.stage}</span>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-pine-900/55">
                <DomainIcon size={12} aria-hidden /> {prob?.domain === 'agri' ? 'Agriculture' : 'Healthcare'} · {prob?.location}
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {team.map((t) => (
                  <span key={t.id} className="flex items-center gap-1.5 rounded-full bg-pine-900/[0.04] py-1 pl-1 pr-2.5 ring-1 ring-pine-900/10">
                    <Avatar user={t} size={22} />
                    <span className="text-xs font-bold text-ink">{t.name.split(' ')[0]}</span>
                    <span className="text-xs text-pine-900/50">{t.branch?.split(' ')[0] ?? t.userType}</span>
                  </span>
                ))}
                {mentor && (
                  <span className="chip bg-royal-100 text-royal-800">
                    <GraduationCap size={12} aria-hidden /> {mentor.name.split(' ')[0]}
                  </span>
                )}
              </div>
              <div className="mt-3 flex flex-wrap gap-1">
                {branches.map((b) => <span key={b} className="chip bg-pine-50 text-pine-800">{b}</span>)}
              </div>
              <div className="mt-3"><Bar value={prj.stageProgress} height="h-1.5" /></div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
