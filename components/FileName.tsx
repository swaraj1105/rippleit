/** One line, always: a long name is cut in the middle so the extension (.pdf) stays visible. Display only. */
export function FileName({ name, className }: { name: string; className?: string }) {
  const dot = name.lastIndexOf(".")
  const hasExt = dot > 0 && name.length - dot <= 8
  const base = hasExt ? name.slice(0, dot) : name
  const ext = hasExt ? name.slice(dot) : ""
  return (
    <span className={`flex min-w-0 ${className ?? ""}`} title={name}>
      <span className="truncate">{base}</span>
      {ext && <span className="shrink-0">{ext}</span>}
    </span>
  )
}
