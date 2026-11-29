import { useEffect, useState } from 'react'
import { CloudOff, RefreshCw, Wifi } from 'lucide-react'
import { useOnlineStatus } from '@/lib/net'

/** Fixed banner for offline state and successful reconnection. */
export default function NetworkBanner() {
  const online = useOnlineStatus()
  const [wasOffline, setWasOffline] = useState(false)
  const [justBack, setJustBack] = useState(false)

  useEffect(() => {
    if (!online) { setWasOffline(true); setJustBack(false); return }
    if (wasOffline) {
      setJustBack(true)
      const t = setTimeout(() => setJustBack(false), 4000)
      return () => clearTimeout(t)
    }
  }, [online, wasOffline])

  if (online && !justBack) return null

  return (
    <div className="pointer-events-none fixed inset-x-0 top-2 z-[85] flex justify-center px-3" role="status" aria-live="polite">
      <div className={online
        ? 'flex items-center gap-2 rounded-full bg-pine-800 px-4 py-2 text-xs font-bold text-paper shadow-pop'
        : 'flex items-center gap-2 rounded-full bg-rose-700 px-4 py-2 text-xs font-bold text-paper shadow-pop'}>
        {online ? <Wifi size={13} /> : <CloudOff size={13} />}
        {online
          ? 'Back online — retrying saved work'
          : 'You are offline. Drafts are saved on this device; submissions will retry when you reconnect.'}
        {!online && <RefreshCw size={12} className="animate-spin" aria-hidden />}
      </div>
    </div>
  )
}
