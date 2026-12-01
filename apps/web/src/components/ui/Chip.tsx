import { ColorToken } from "@/lib/palette";

export function Dot({ token }: { token: ColorToken }) {
  return <span aria-hidden className={`inline-block h-2 w-2 rounded-full dot-${token}`} />
}

export function Chip({ token, children, outline = false }: { token?: ColorToken; children: React.ReactNode; outline?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs ${outline ? 'border border-text/30' : 'bg-chip text-chip-fg'}`}>
      {token && <Dot token={token} />}
      {children}
    </span>
  )
}