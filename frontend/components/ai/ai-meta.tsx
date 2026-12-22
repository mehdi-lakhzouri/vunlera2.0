import {
  Brain,
  Braces,
  Eye,
  MessageSquareText,
  Waypoints,
  Wrench,
  type LucideIcon,
} from "lucide-react"

import { Badge } from "@/components/ui/badge"
import type {
  AiCapabilities,
  AiModel,
  AiModelType,
  AiProfileName,
  AiProvider,
  AiProviderStatus,
  AiProviderType,
} from "@/lib/api/models"
import { cn } from "@/lib/utils"

export const PROVIDER_TYPES = [
  "OPENAI",
  "ANTHROPIC",
  "GEMINI",
  "XAI",
] as const satisfies readonly AiProviderType[]

/** What an administrator recognises: the vendor, where its keys come from. */
export const PROVIDERS: Record<
  AiProviderType,
  {
    label: string
    monogram: string
    tone: string
    keyHint: string
    console: string
    example: string
  }
> = {
  OPENAI: {
    label: "OpenAI",
    monogram: "OA",
    tone: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-400",
    keyHint: "Starts with sk-",
    console: "platform.openai.com",
    example: "gpt-5-mini",
  },
  ANTHROPIC: {
    label: "Anthropic",
    monogram: "AN",
    tone: "bg-orange-500/12 text-orange-700 dark:text-orange-400",
    keyHint: "Starts with sk-ant-",
    console: "console.anthropic.com",
    example: "claude-haiku-4-5",
  },
  GEMINI: {
    label: "Google Gemini",
    monogram: "GE",
    tone: "bg-blue-500/12 text-blue-700 dark:text-blue-400",
    keyHint: "From Google AI Studio",
    console: "aistudio.google.com",
    example: "gemini-2.5-flash",
  },
  XAI: {
    label: "xAI",
    monogram: "XA",
    tone: "bg-zinc-500/15 text-zinc-700 dark:text-zinc-300",
    keyHint: "Starts with xai-",
    console: "console.x.ai",
    example: "grok-4",
  },
}

export function ProviderMark({
  type,
  className,
}: {
  type: AiProviderType
  className?: string
}) {
  const { monogram, tone } = PROVIDERS[type]
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex size-10 shrink-0 items-center justify-center rounded-2xl text-xs font-bold tracking-wide",
        tone,
        className,
      )}
    >
      {monogram}
    </span>
  )
}

const STATUS: Record<
  AiProviderStatus,
  { label: string; dot: string; className: string }
> = {
  UNTESTED: {
    label: "Not tested",
    dot: "bg-muted-foreground",
    className: "text-muted-foreground",
  },
  CONNECTED: {
    label: "Connected",
    dot: "bg-green-500",
    className:
      "border-green-500/30 bg-green-500/10 text-green-700 dark:text-green-400",
  },
  FAILED: {
    label: "Failed",
    dot: "bg-destructive",
    className: "border-destructive/30 bg-destructive/10 text-destructive",
  },
}

export function ProviderStatusBadge({
  provider: { status, enabled },
}: {
  provider: Pick<AiProvider, "status" | "enabled">
}) {
  if (!enabled) return <Badge variant="outline">Disabled</Badge>
  const { label, dot, className } = STATUS[status]
  return (
    <Badge variant="outline" className={className}>
      <span aria-hidden className={cn("size-1.5 rounded-full", dot)} />
      {label}
    </Badge>
  )
}

export const MODEL_TYPES: Record<
  AiModelType,
  { label: string; icon: LucideIcon; description: string }
> = {
  CHAT: {
    label: "Chat",
    icon: MessageSquareText,
    description: "Reads and writes text: triage, reasoning, reports.",
  },
  EMBEDDING: {
    label: "Embedding",
    icon: Waypoints,
    description: "Turns text into vectors, for search in the knowledge base.",
  },
}

export const CAPABILITIES: {
  key: keyof AiCapabilities
  label: string
  icon: LucideIcon
  description: string
}[] = [
  {
    key: "structuredOutputs",
    label: "Structured outputs",
    icon: Braces,
    description: "Answers in a JSON shape that the engine imposes.",
  },
  {
    key: "toolCalling",
    label: "Tool calling",
    icon: Wrench,
    description: "Asks the engine to run a tool and reads its result.",
  },
  {
    key: "vision",
    label: "Vision",
    icon: Eye,
    description: "Reads images, such as screenshots.",
  },
  {
    key: "reasoning",
    label: "Reasoning",
    icon: Brain,
    description: "Thinks before answering: slower, better on hard cases.",
  },
]

export function CapabilityBadges({ model }: { model: AiModel }) {
  const present = CAPABILITIES.filter(({ key }) => model.capabilities[key])
  if (present.length === 0) return null
  return (
    <div className="flex flex-wrap gap-1">
      {present.map(({ key, label, icon: Icon }) => (
        <Badge key={key} variant="secondary" className="font-normal">
          <Icon /> {label}
        </Badge>
      ))}
    </div>
  )
}

export const PROFILE_NAMES = [
  "FAST",
  "REASONING",
  "REPORTING",
  "EMBEDDING",
] as const satisfies readonly AiProfileName[]

/** What the engine asks each profile for. */
export const PROFILES: Record<
  AiProfileName,
  { label: string; modelType: AiModelType; description: string }
> = {
  FAST: {
    label: "Fast",
    modelType: "CHAT",
    description: "Short, frequent tasks where speed and cost matter most.",
  },
  REASONING: {
    label: "Reasoning",
    modelType: "CHAT",
    description: "Hard decisions, such as whether a finding is real.",
  },
  REPORTING: {
    label: "Reporting",
    modelType: "CHAT",
    description: "Long, careful writing for reports and explanations.",
  },
  EMBEDDING: {
    label: "Embedding",
    modelType: "EMBEDDING",
    description: "Vectors for the knowledge base. Never changes model silently.",
  },
}

const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})
const smallUsd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumSignificantDigits: 2,
})

/** Cents for real amounts; tiny test costs keep two significant digits. */
export const formatUsd = (value: number) =>
  value > 0 && value < 0.01 ? smallUsd.format(value) : usd.format(value)

const compact = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
})

export const formatTokens = (value: number) => compact.format(value)

/** "USD per million tokens", in the precision of the catalogues. */
export const formatPrice = (value: number) =>
  `$${value.toLocaleString("en-US", { maximumFractionDigits: 4 })}`
