import type { Metadata } from 'next'
import Link from 'next/link'
import { MailCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'

export const metadata: Metadata = { title: 'Confirm your email' }

export default function SignUpSuccessPage() {
  return (
    <div className="space-y-6 text-center">
      <div className="mx-auto flex size-14 items-center justify-center rounded-full bg-primary/10 text-primary">
        <MailCheck className="size-7" aria-hidden="true" />
      </div>
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">Check your inbox</h1>
        <p className="text-sm text-muted-foreground leading-relaxed">
          We&apos;ve sent a confirmation link to your email. Click it to activate your SahayaK account,
          then sign in to continue.
        </p>
      </div>
      <Button asChild variant="outline" className="w-full">
        <Link href="/auth/login">Go to sign in</Link>
      </Button>
    </div>
  )
}
