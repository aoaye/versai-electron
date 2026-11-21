import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'

import { cn } from '@/lib/utils'

const badgeVariants = cva(
  'inline-flex items-center rounded-md border font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2',
  {
    variants: {
      variant: {
        default: 'border-transparent bg-primary text-primary-foreground hover:bg-primary/80',
        secondary:
          'border-transparent bg-secondary text-secondary-foreground hover:bg-secondary/80',
        destructive:
          'border-transparent bg-destructive text-destructive-foreground hover:bg-destructive/80',
        outline: 'border-border-subtle text-foreground',
        info: 'border-banner-info-border bg-banner-info-bg text-banner-info-fg',
        warning: 'border-banner-warning-border bg-banner-warning-bg text-banner-warning-fg',
        success: 'border-banner-success-border bg-banner-success-bg text-banner-success-fg',
        danger: 'border-banner-danger-border bg-banner-danger-bg text-banner-danger-fg',
        neutral: 'border-border-subtle bg-background-secondary text-text-secondary'
      },
      size: {
        xs: 'px-1.5 py-0 text-2xs',
        sm: 'px-2.5 py-0.5 text-xs'
      }
    },
    defaultVariants: {
      variant: 'default',
      size: 'sm'
    }
  }
)

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>, VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, size, ...props }: BadgeProps): React.JSX.Element {
  return <div className={cn(badgeVariants({ variant, size }), className)} {...props} />
}

export { Badge, badgeVariants }
