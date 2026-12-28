import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Bell, BellOff, CheckCheck, CheckCircle2, ClipboardList, Clock, Flag, FlaskConical,
  GraduationCap, Handshake, MessageSquare, Target, Users2,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useStore } from '@/data/store'
import { EmptyState, PageHeader, Skeleton, cx } from '@/ui/common'
import { usePageLoading, useThrottledCallback } from '@/lib/hooks'

const TYPE_ICON: Record<string, LucideIcon> = {
  match: Target, invite: Handshake, task: ClipboardList, deadline: Clock, expert: GraduationCap,
  kg: MessageSquare, milestone: Flag, validation: FlaskConical, solution: CheckCircle2,
  system: Bell, community: Users2,
}

type Filter = 'all' | 'unread' | 'matches' | 'tasks'

export default function Notifications() {
  const currentUser = useStore((s) => s.currentUser)
  const notifications = useStore((s) => s.notifications)
  const markAllRead = useStore((s) => s.markAllRead)
  const markRead = useStore((s) => s.markRead)
  const setToast = useStore((s) => s.setToast)
  const loading = usePageLoading()
  const [filter, setFilter] = useState<Filter>('all')

  const mine = useMemo(
    () => notifications.filter((n) => n.userId === currentUser?.id),
    [notifications, currentUser],
  )
  const unreadCount = mine.filter((n) => !n.read).length

  const shown = useMemo(() => {
    if (filter === 'unread') return mine.filter((n) => !n.read)
    if (filter === 'matches') return mine.filter((n) => n.type === 'match' || n.type === 'invite')
    if (filter === 'tasks') return mine.filter((n) => ['task', 'deadline', 'milestone', 'validation'].includes(n.type))
    return mine
  }, [mine, filter])

  const markAll = useThrottledCallback(() => {
    markAllRead()
    setToast('All notifications marked as read', 'success')
  }, 900)

  const tabs: { id: Filter; label: string; count: number }[] = [
    { id: 'all', label: 'All', count: mine.length },
    { id: 'unread', label: 'Unread', count: unreadCount },
    { id: 'matches', label: 'Matches & invites', count: mine.filter((n) => n.type === 'match' || n.type === 'invite').length },
    { id: 'tasks', label: 'Tasks & reviews', count: mine.filter((n) => ['task', 'deadline', 'milestone', 'validation'].includes(n.type)).length },
  ]

  return (
    <div className="container-p max-w-3xl py-8">
      <PageHeader
        icon={Bell}
        eyebrow="Inbox"
        title="Notifications"
        subtitle="Matches, invitations, tasks, deadlines, expert feedback, replies, milestones and validation requests"
        actions={unreadCount > 0 && (
          <button className="btn-secondary text-xs" onClick={markAll}><CheckCheck size={14} aria-hidden /> Mark all read</button>
        )}
      />

      <div className="mb-4 mt-6 flex flex-wrap gap-1.5" role="tablist" aria-label="Filter notifications">
        {tabs.map((tab) => (
          <button
            key={tab.id} role="tab" aria-selected={filter === tab.id} onClick={() => setFilter(tab.id)}
            className={cx('chip min-h-[36px] border px-3 transition-colors',
              filter === tab.id ? 'border-pine-800 bg-pine-800 text-paper' : 'border-pine-900/15 bg-paper text-pine-900/65 hover:border-pine-400')}
          >
            {tab.label} <span className="tabular-nums opacity-70">{tab.count}</span>
          </button>
        ))}
      </div>

      {loading ? (
        <div className="card divide-y divide-pine-900/5" aria-busy="true" aria-label="Loading notifications">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="flex items-start gap-3 px-5 py-4">
              <Skeleton className="h-5 w-5 rounded-full" />
              <div className="flex-1 space-y-2"><Skeleton className="h-3.5 w-3/4" /><Skeleton className="h-2.5 w-24" /></div>
            </div>
          ))}
        </div>
      ) : shown.length === 0 ? (
        <EmptyState
          icon={unreadCount > 0 ? <CheckCheck size={24} /> : <BellOff size={24} />}
          title={filter === 'unread' ? 'You are all caught up' : 'Nothing here yet'}
          sub={filter === 'unread'
            ? 'New matches, review requests and community replies will appear here.'
            : 'When a problem matches your skills or a team needs you, you will see it here.'}
          action={filter !== 'all' ? <button className="btn-secondary" onClick={() => setFilter('all')}><BellOff size={14} aria-hidden /> Show all</button> : undefined}
        />
      ) : (
        <div className="card divide-y divide-pine-900/5">
          {shown.map((n) => {
            const Icon = TYPE_ICON[n.type] ?? Bell
            return (
              <Link
                key={n.id} to={n.link ?? '#'} onClick={() => markRead(n.id)}
                className={cx('flex items-start gap-3 px-5 py-4 transition-colors hover:bg-pine-900/[0.04]', !n.read && 'bg-pine-50/50')}
              >
                <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-pine-50 text-pine-700">
                  <Icon size={16} aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium leading-snug text-ink">{n.text}</span>
                  <span className="mt-0.5 block text-xs text-pine-900/50">{n.at}</span>
                </span>
                {!n.read && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-pine-600" aria-label="Unread" />}
              </Link>
            )
          })}
        </div>
      )}
    </div>
  )
}
