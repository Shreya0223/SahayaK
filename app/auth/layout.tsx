import Link from 'next/link'
import { Logo } from '@/components/logo'

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-svh lg:grid-cols-2">
      <aside className="relative hidden flex-col justify-between bg-sidebar p-10 text-sidebar-foreground lg:flex">
        <Link href="/" className="inline-flex">
          <Logo variant="light" />
        </Link>
        <div className="max-w-md space-y-4">
          <p className="text-sm font-medium uppercase tracking-widest text-sidebar-primary">
            Government of Jharkhand
          </p>
          <h2 className="text-3xl font-semibold leading-tight text-balance">
            Where community problems meet the people who can solve them.
          </h2>
          <p className="text-sidebar-foreground/70 leading-relaxed">
            SahayaK connects citizens, universities, industry, NGOs and government
            departments to turn local challenges into measurable impact.
          </p>
        </div>
        <ul className="grid grid-cols-3 gap-6 text-sm">
          <li>
            <p className="text-2xl font-semibold">24</p>
            <p className="text-sidebar-foreground/60">Districts covered</p>
          </li>
          <li>
            <p className="text-2xl font-semibold">11</p>
            <p className="text-sidebar-foreground/60">Challenge domains</p>
          </li>
          <li>
            <p className="text-2xl font-semibold">5</p>
            <p className="text-sidebar-foreground/60">Stakeholder types</p>
          </li>
        </ul>
      </aside>
      <main className="flex flex-col p-6 md:p-10">
        <div className="mb-8 flex justify-between lg:hidden">
          <Link href="/" className="inline-flex">
            <Logo />
          </Link>
        </div>
        <div className="flex flex-1 items-center justify-center">
          <div className="w-full max-w-sm">{children}</div>
        </div>
      </main>
    </div>
  )
}
