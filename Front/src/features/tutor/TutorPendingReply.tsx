import Spinner from '@/components/ui/Spinner';

/** The conversation's live region announces this once; decorative motion stays silent. */
export default function TutorPendingReply() {
  return (
    <div className="space-y-3 rounded-panel border border-border bg-card p-4">
      <div className="flex items-center gap-2 text-caption font-semibold text-primary">
        <Spinner decorative size="sm" />
        <p>답변을 생성하고 있어요</p>
        <span aria-hidden="true" className="ml-auto flex gap-1">
          {[0, 150, 300].map((delay) => (
            <span
              key={delay}
              className="size-1.5 animate-bounce rounded-full bg-primary motion-reduce:animate-none"
              style={{ animationDelay: `${delay}ms` }}
            />
          ))}
        </span>
      </div>
      <p className="text-xs text-text-3">잠시만 기다려 주세요.</p>
      <div aria-hidden="true" className="space-y-2 motion-safe:animate-pulse">
        <div className="h-2 w-full rounded-full bg-tint" />
        <div className="h-2 w-2/3 rounded-full bg-tint" />
      </div>
    </div>
  );
}
