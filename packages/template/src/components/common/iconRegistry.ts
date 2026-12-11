import type { LucideIcon } from 'lucide-react'
import {
  Bell,
  Bot,
  ChartNoAxesColumn,
  ChartNoAxesCombined,
  HelpCircle,
  Link,
  ListChecks,
  Music2,
  RefreshCw,
  Send,
  Tv,
  WandSparkles
} from 'lucide-react'

const iconRegistry: Record<string, LucideIcon> = {
  Bell,
  Bot,
  ChartNoAxesColumn,
  ChartNoAxesCombined,
  Link,
  ListChecks,
  Music2,
  RefreshCw,
  Send,
  Tv,
  WandSparkles
}

export const DEFAULT_FALLBACK_ICON = HelpCircle

export const resolveIcon = (iconName: string): LucideIcon => {
  return iconRegistry[iconName] ?? DEFAULT_FALLBACK_ICON
}
