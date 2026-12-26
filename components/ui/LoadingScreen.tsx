import { Lock, MessageCircle } from "lucide-react"

type LoadingScreenProps = {
  title?: string
  subtitle?: string
}

export function LoadingScreen({
  title = "ChatApp",
  subtitle = "Preparing your encrypted conversations...",
}: LoadingScreenProps) {
  return (
    <div className="relative flex min-h-[100dvh] w-full items-center justify-center overflow-hidden bg-gradient-to-br from-slate-50 via-blue-50/50 to-indigo-50 px-4">
      {/* Ambient background blobs */}
      <div className="pointer-events-none absolute -left-24 -top-24 h-80 w-80 rounded-full bg-blue-200/40 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 -right-24 h-80 w-80 rounded-full bg-indigo-200/40 blur-3xl" />

      <div className="fade-in relative w-full max-w-sm rounded-3xl border border-white/80 bg-white/85 p-8 text-center shadow-[0_20px_60px_rgba(15,23,42,0.08)] backdrop-blur-xl">
        {/* Animated brand icon */}
        <div className="relative mx-auto mb-6 flex h-20 w-20 items-center justify-center">
          <span className="absolute inset-0 animate-ping rounded-[26px] bg-blue-500/20 [animation-duration:2.2s]" />
          <div className="relative flex h-20 w-20 items-center justify-center rounded-[26px] bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-lg shadow-blue-600/25">
            <MessageCircle size={36} strokeWidth={1.8} />
          </div>
          <div className="absolute -bottom-1.5 -right-1.5 flex h-8 w-8 items-center justify-center rounded-xl border-2 border-white bg-emerald-500 text-white shadow-md">
            <Lock size={14} strokeWidth={2.4} />
          </div>
        </div>

        <h1 className="text-xl font-bold tracking-tight text-slate-900">
          {title}
        </h1>
        <p className="mt-1.5 text-sm text-slate-500">{subtitle}</p>

        {/* Skeleton chat preview */}
        <div className="mt-6 space-y-2.5 rounded-2xl border border-slate-100 bg-slate-50/80 p-3.5 text-left">
          <div className="flex items-center gap-2.5">
            <div className="h-7 w-7 shrink-0 animate-pulse rounded-full bg-blue-200/70" />
            <div className="h-6 w-3/4 animate-pulse rounded-xl rounded-tl-none bg-white shadow-sm" />
          </div>
          <div className="flex items-center justify-end gap-2.5">
            <div className="h-6 w-2/3 animate-pulse rounded-xl rounded-tr-none bg-indigo-100/90 [animation-delay:150ms]" />
          </div>
          <div className="flex items-center gap-2.5">
            <div className="h-7 w-7 shrink-0 animate-pulse rounded-full bg-slate-200/80 [animation-delay:300ms]" />
            <div className="h-5 w-1/2 animate-pulse rounded-xl rounded-tl-none bg-white shadow-sm [animation-delay:300ms]" />
          </div>
        </div>

        {/* Status dots + encrypted label */}
        <div className="mt-6 flex items-center justify-center gap-2">
          <div className="flex items-center gap-1">
            <span className="typing-dot" />
            <span className="typing-dot" />
            <span className="typing-dot" />
          </div>
          <span className="text-xs font-medium text-slate-400">
            End-to-end encrypted
          </span>
        </div>
      </div>
    </div>
  )
}
