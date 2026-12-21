import type { Metadata } from 'next'
import Link from 'next/link'
import { AlertTriangle } from 'lucide-react'
import { Button } from '@/components/ui/button'

export const metadata: Metadata = { title: 'Authentication problem' }

const MESSAGES: Record<string, { title: string; body: string }> = {
  profile: {
    title: 'Profile not found',
    body: 'Your account exists but the profile could not be loaded. Please sign out and sign in again, or contact support.',
  },
  inactive: {
    title: 'Account deactivated',
    body: 'This account has been deactivated by a platform administrator. Contact support if you believe this is a mistake.',
  },
  default: {
    title: 'Something went wrong',
    body: 'The sign-in link may have expired or already been used. Please try again.',
  },
}

export default async function AuthErrorPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string }>
}) {
  const { reason } = await searchParams
  const m = MESSAGES[reason ?? ''] ?? MESSAGES.default
  return (
    <div className="space-y-6 text-center">
      <div className="mx-auto flex size-14 items-center justify-center rounded-full bg-destructive/10 text-destructive">
        <AlertTriangle className="size-7" aria-hidden="true" />
      </div>
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">{m.title}</h1>
        <p className="text-sm text-muted-foreground leading-relaxed">{m.body}</p>
      </div>
      <Button asChild className="w-full">
        <Link href="/auth/login">Back to sign in</Link>
      </Button>
    </div>
  )
}
