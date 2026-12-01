type AvatarProps = {
    name: string
    src?: string | null
    /** ขนาดและขนาดตัวอักษร เช่น 'h-10 w-10 text-base' */
    className?: string
}

// วงกลมรูปผู้เขียน: มีรูปใช้รูป ไม่มีใช้ตัวอักษรแรกของนามปากกา
export function Avatar({ name, src, className = 'h-10 w-10 text-base' }: AvatarProps) {
    return (
        <span
            className={`flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary font-serif text-primary-fg ring-2 ring-chip ${className}`}
        >
            {src
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={src} alt="" className="h-full w-full object-cover" />
                : <span aria-hidden>{name[0]?.toUpperCase()}</span>}
        </span>
    )
}