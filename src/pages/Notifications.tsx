import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { BellOff, CheckCheck } from 'lucide-react'
import { useStore } from '@/data/store'
import { EmptyState, SectionHeading, Skeleton, cx } from '@/ui/common'
import { usePageLoading, useThrottledCallback } from '@/lib/hooks'

const TYPE_ICON: Record<string, string> = {
  match: '🎯', invite: '🤝', task: '📋', deadline: '⏰', expert: '👨‍🏫',
  kg: '💬', milestone: '🏁', validation: '🧪', solution: '✅', system: '🔔', community: '👥',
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
      <SectionHeading
        icon="🔔" title="Notifications"
        sub="Matches, invitations, tasks, deadlines, expert feedback, replies, milestones and validation requests"
        action={unreadCount > 0 && (
          <button className="btn-secondary text-xs" onClick={markAll}><CheckCheck size={14} /> Mark all read</button>
        )}
      />

      <div className="mb-4 flex flex-wrap gap-1.5" role="tablist" aria-label="Filter notifications">
        {tabs.map((tab) => (
          <button
            key={tab.id} role="tab" aria-selected={filter === tab.id} onClick={() => setFilter(tab.id)}
            className={cx('chip border px-3 py-1.5 transition',
              filter === tab.id ? 'border-pine-800 bg-pine-800 text-paper' : 'border-pine-900/15 bg-paper text-pine-900/60 hover:border-pine-400')}
          >
            {tab.label} <span className="opacity-70">{tab.count}</span>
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
        <EmptyState icon={unreadCount > 0 ? '✅' : '🔔'} title={filter === 'unread' ? 'You are all caught up' : 'Nothing here yet'}
          sub={filter === 'unread'
            ? 'New matches, review requests and community replies will appear here.'
            : 'When a problem matches your skills or a team needs you, you will see it here.'}
          action={filter !== 'all' ? <button className="btn-secondary" onClick={() => setFilter('all')}><BellOff size={14} /> Show all</button> : undefined} />
      ) : (
        <div className="card divide-y divide-pine-900/5">
          {shown.map((n) => (
            <Link
              key={n.id} to={n.link ?? '#'} onClick={() => markRead(n.id)}
              className={cx('flex items-start gap-3 px-5 py-4 transition hover:bg-pine-900/[0.04]', !n.read && 'bg-pine-50/50')}
            >
              <span className="text-lg" aria-hidden>{TYPE_ICON[n.type] ?? '🔔'}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium leading-snug text-ink">{n.text}</span>
                <span className="mt-0.5 block text-[11px] text-pine-900/45">{n.at}</span>
              </span>
              {!n.read && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-pine-600" aria-label="Unread" />}
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
