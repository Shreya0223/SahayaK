import { cn } from '@/lib/utils'

export function Logo({
  variant = 'default',
  className,
}: {
  variant?: 'default' | 'light'
  className?: string
}) {
  return (
    <span className={cn('inline-flex items-center gap-2', className)}>
      <span
        aria-hidden="true"
        className={cn(
          'flex size-8 items-center justify-center rounded-md text-sm font-bold',
          variant === 'light'
            ? 'bg-sidebar-primary text-sidebar-primary-foreground'
            : 'bg-primary text-primary-foreground',
        )}
      >
        S
      </span>
      <span
        className={cn(
          'text-lg font-semibold tracking-tight',
          variant === 'light' ? 'text-sidebar-foreground' : 'text-foreground',
        )}
      >
        Sahaya<span className={variant === 'light' ? 'text-sidebar-primary' : 'text-accent'}>K</span>
      </span>
    </span>
  )
}
