/** ปกหนังสือ 2:3 มีสันพับด้านซ้าย (ดู .book-cover ใน globals) ไม่มีรูป = ปกตัวอักษรจากชื่อเรื่อง */
export function BookCover({ title, src, alt = '', className = '' }: {
  title: string; src?: string | null; alt?: string; className?: string
}) {
  return (
    <div
      className={`book-cover aspect-[2/3] bg-[linear-gradient(150deg,rgb(var(--c-accent)/.8),rgb(var(--c-plum)/.45))] ${className}`}
      style={src ? undefined : { containerType: 'size' }}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={alt} width={400} height={600} decoding="async" className="h-full w-full object-cover" />
      ) : (
        <span
          aria-hidden="true"
          className="absolute inset-0 grid place-items-center p-[14%] text-center font-serif font-bold leading-[1.35] text-[rgb(var(--bg))] [text-wrap:balance]"
          style={{ fontSize: '11cqw' }}
        >
          <span className="line-clamp-5">{title}</span>
        </span>
      )}
    </div>
  )
}
