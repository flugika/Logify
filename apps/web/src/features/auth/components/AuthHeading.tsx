export function AuthHeading({ title, subtitle }: { title: string; subtitle?: string }) {
    return (
        <header className="mb-8">
            <h1 className="font-serif text-3xl font-bold sm:text-4xl">{title}</h1>
            {subtitle && <p className="mt-2 text-text/75">{subtitle}</p>}
        </header>
    )
}
