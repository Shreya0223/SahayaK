import { Link } from 'react-router-dom'
import { FolderKanban, GraduationCap, HeartPulse, Wheat } from 'lucide-react'
import { useStore, isCommunity } from '@/data/store'
import { Bar, EmptyState, PageHeader, cx } from '@/ui/common'
import type { Project } from '@/data/types'

export function ProjectRow({ prj }: { prj: Project }) {
  const problems = useStore((s) => s.problems)
  const users = useStore((s) => s.users)
  const prob = problems.find((x) => x.id === prj.problemId)
  const mentor = users.find((u) => u.id === prj.mentorId)
  const DomainIcon = prob?.domain === 'agri' ? Wheat : HeartPulse
  return (
    <Link to={`/project/${prj.id}`} className="card card-hover block p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-base font-extrabold text-ink">{prj.name}</span>
        <span className={cx('chip',
          prj.solutionStatus === 'Solved' ? 'bg-pine-100 text-pine-800' : prj.solutionStatus === 'Needs Improvement' ? 'bg-rose-100 text-rose-700' : 'bg-pine-900/5 text-pine-900/70')}>
          {prj.solutionStatus ?? `${prj.stage} · ${prj.stageProgress}%`}
        </span>
      </div>
      <div className="mt-1.5 flex items-center gap-1.5 text-xs text-pine-900/55">
        <DomainIcon size={12} className="shrink-0" aria-hidden />
        <span className="min-w-0 truncate">{prob?.title.slice(0, 84)}…</span>
      </div>
      <div className="mt-3 flex items-center gap-3">
        <div className="min-w-0 flex-1"><Bar value={prj.stageProgress} /></div>
        <span className="flex shrink-0 items-center gap-1 text-xs font-bold text-pine-900/55">
          {prj.team.length} members
          {mentor && <><GraduationCap size={12} aria-hidden /> {mentor.name.split(' ')[0]}</>}
        </span>
      </div>
    </Link>
  )
}

export default function MyProjects() {
  const currentUser = useStore((s) => s.currentUser)
  const users = useStore((s) => s.users)
  const projects = useStore((s) => s.projects)
  const problems = useStore((s) => s.problems)
  const me = users.find((u) => u.id === currentUser?.id)

  const mine = projects.filter((p) => p.team.includes(me?.id ?? ''))
  const mentoring = projects.filter((p) => p.mentorId === me?.id)
  const reported = problems.filter((p) => p.reporterId === me?.id && p.projectId)
  const reportedProjects = projects.filter((p) => reported.some((r) => r.projectId === p.id))
  const isFaculty = me?.role === 'faculty'
  const showList = isFaculty ? mentoring : isCommunity(me?.role) ? reportedProjects : mine

  return (
    <div className="container-p max-w-5xl py-8">
      <PageHeader
        icon={FolderKanban}
        eyebrow="Projects"
        title="My projects"
        subtitle={isFaculty ? 'Projects you mentor as domain expert'
          : isCommunity(me?.role) ? 'Projects working on problems you reported'
            : 'Teams you are part of'}
      />
      <div className="mt-6 space-y-4">
        {showList.map((prj) => <ProjectRow key={prj.id} prj={prj} />)}
        {showList.length === 0 && (
          <EmptyState
            icon={<FolderKanban size={24} />} title="No projects here yet"
            sub={isCommunity(me?.role)
              ? 'When a team starts working on one of your reported problems, it appears here.'
              : 'Join a team from Discover Problems, or build one from a problem page.'}
            action={<Link to="/discover" className="btn-primary">Discover problems</Link>}
          />
        )}
      </div>
    </div>
  )
}
