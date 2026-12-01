import Link from 'next/link'
import { getMyDrafts, getMoods, getCategories, type DraftItem, type Taxonomy } from '@/lib/data'
import { type Locale } from '@/lib/i18n'
import { getT } from '@/lib/i18n/t'
import { AmbientFeed } from '@/features/articles/components/AmbientFeed'
import { Reveal } from '@/features/articles/components/Reveal'
import { TiltArticle } from '@/features/articles/components/TiltArticle'
import { DraftActions } from '@/features/articles/components/DraftActions'
import {
    ArrowIcon, DraftCover, DraftWave, Dot, Eq, GLASS, PILL, PenIcon,
    draftTint, isStale, relativeTime, stageOf, tintStyle,
} from '@/features/articles/components/DraftParts'
import { DraftsStats } from '@/features/articles/components/DraftsStats'

const TITLE_HOVER = 'decoration-[rgb(var(--tint))] decoration-2 underline-offset-[6px] group-hover:underline group-focus-within:underline'

export default async function DraftsPage({ params }: { params: Promise<{ locale: Locale }> }) {
    const { locale } = await params
    const t = getT(locale)
    const a = t.articles
    const [drafts, moods, categories] = await Promise.all([getMyDrafts(), getMoods(), getCategories()])

    const nm = (x: Pick<Taxonomy, 'name_th' | 'name_en'>) => (locale === 'th' ? x.name_th : x.name_en)
    const moodTok = Object.fromEntries(moods.map((m) => [m.slug, m.color_token ?? undefined]))
    const catOf = (d: DraftItem) => categories.find((c) => c.slug === d.category)
    const moodsOf = (d: DraftItem) => d.moods.slice(0, 2).map((s) => moods.find((m) => m.slug === s)).filter((m): m is Taxonomy => !!m)
    const tintOf = (d: DraftItem) => draftTint(d, moodTok, catOf(d)?.color_token)

    const labels = { delete: a.deleteDraft, confirm: a.confirmDelete, cancel: a.coverCancel, deleting: a.stageSaving }
    // ข้อความ toast ขึ้นกับชื่อเรื่องของแต่ละใบ: ประกอบฝั่ง server แล้วส่งเป็นสตริงสำเร็จรูป
    const labelsOf = (d: DraftItem) => ({ ...labels, deleted: a.draftDeleted(d.title || a.untitled) })
    const [first, ...rest] = drafts

    const Meta = ({ d, stage = true }: { d: DraftItem; stage?: boolean }) => {
        const updated = new Date(d.updated_at)
        const stale = isStale(d.updated_at)
        return (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px]">
                <span className={PILL}>{a.wordCount(d.word_count)}</span>
                {stage && <span className="font-medium text-[rgb(var(--tint))]">{a[stageOf(d.word_count)]}</span>}
                <time dateTime={updated.toISOString()} className={stale ? 'text-text/80' : 'text-text/65'}>
                    {stale ? a.waitingFor(relativeTime(updated, locale)) : relativeTime(updated, locale)}
                </time>
            </div>
        )
    }

    const SoundLine = ({ d }: { d: DraftItem }) =>
        d.clip ? (
            <span className="inline-flex min-w-0 items-center gap-1.5 text-[13px] text-text/85">
                <Eq /><span className="truncate">{d.clip.title} · {d.clip.artist}</span>
            </span>
        ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-text/30 px-2.5 py-0.5 text-xs text-text/70">
                + {a.addSoundtrack}
            </span>
        )

    return (
        <div className="bleed">
            <div className="mx-auto max-w-[1200px] space-y-10 px-5 pb-20 sm:px-8">
                <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-5 pt-2">
                    <div className="min-w-0">
                        <p className="text-sm text-text/70">{a.draftsEyebrow}</p>
                        <h1 className="font-serif text-4xl font-bold leading-tight sm:text-5xl">{a.myDrafts}</h1>
                    </div>
                    {drafts.length > 0 && (
                        <Link href={`/${locale}/write`} className="btn btn-primary shrink-0">
                            <PenIcon className="h-4 w-4" />{a.startWriting}
                        </Link>
                    )}
                </header>

                {drafts.length === 0 ? (
                    <div className="relative isolate flex flex-col items-center overflow-hidden rounded-[32px] border-2 border-dashed border-text/15 bg-surface/60 px-6 py-20 text-center">
                        <div className="relative mb-8 h-40 w-40" aria-hidden>
                            <div className="vinyl-glow absolute inset-0 rounded-full" />
                            <div className="vinyl-disc vinyl-spin relative h-full w-full overflow-hidden rounded-full">
                                <div className="vinyl-grooves absolute inset-0 rounded-full" />
                                <div className="vinyl-sheen absolute inset-0 rounded-full" />
                                <div className="vinyl-label absolute left-1/2 top-1/2 h-14 w-14 -translate-x-1/2 -translate-y-1/2 rounded-full" />
                            </div>
                        </div>
                        <p className="max-w-sm font-serif text-2xl font-bold">{a.draftsEmpty}</p>
                        <p className="mt-3 font-serif text-lg italic text-text/70">
                            {a.draftsEmptyLine}<span className="caret caret-blink" aria-hidden />
                        </p>
                        <Link href={`/${locale}/write`} className="btn btn-primary mt-8"><PenIcon className="h-4 w-4" />{a.startWriting}</Link>
                    </div>
                ) : (
                    <>
                        {/* Stats strip */}
                        <DraftsStats
                            locale={locale}
                            drafts={drafts.map((d) => ({
                                id: d.id, title: d.title, words: d.word_count, updatedAt: d.updated_at,
                                token: tintOf(d),
                            }))}
                            labels={{
                                words: a.wordsInProgress, drafts: a.draftsStat, lastWrote: a.lastWrote,
                                spectrum: a.wordSpectrum, writingNow: a.writingNow,
                                stages: { justStarted: a.justStarted, inProgress: a.inProgress, almostThere: a.almostThere },
                                untitled: a.untitled, wordsUnit: a.wordCount,
                            }}
                        />

                        <AmbientFeed>
                            <div className="spot space-y-12">
                                {/* Hero: ล่าสุด */}
                                <Reveal>
                                    <article
                                        data-ambient
                                        data-cover={first.cover_path ?? undefined}
                                        style={tintStyle(tintOf(first))}
                                        className="spot-item group relative isolate grid overflow-hidden rounded-[32px] bg-surface/50 ring-1 ring-text/10 transition-[box-shadow,opacity] duration-500 hover:shadow-[0_40px_90px_-40px_rgb(var(--tint)/.9)] focus-within:shadow-[0_40px_90px_-40px_rgb(var(--tint)/.9)] motion-reduce:transition-none lg:grid-cols-[1fr_1.1fr]"
                                    >
                                        <div className="relative aspect-[4/3] overflow-hidden lg:aspect-auto lg:min-h-[28rem]">
                                            <DraftCover d={first} />
                                        </div>

                                        <div className="flex flex-col justify-end gap-5 p-7 sm:p-10 lg:p-12">
                                            <div className="flex flex-wrap items-center gap-2">
                                                {moodsOf(first).map((m) => <span key={m.slug} className={PILL}><Dot token={m.color_token} />{nm(m)}</span>)}
                                                {catOf(first) && <span className={PILL}><Dot token={catOf(first)!.color_token} />{nm(catOf(first)!)}</span>}
                                            </div>

                                            <Link href={`/${locale}/drafts/${first.id}`} className="block after:absolute after:inset-0 after:content-['']">
                                                <h2 className={`font-serif text-4xl font-bold leading-[1.25] sm:text-5xl ${TITLE_HOVER}`}>{first.title || a.untitled}</h2>
                                                {first.tail && (
                                                    <p className="mt-5 line-clamp-4 whitespace-pre-line border-l-2 border-[rgb(var(--tint))] pl-4 font-serif text-lg italic leading-[1.8] text-text/80">
                                                        …{first.tail}<span className="caret caret-blink text-[rgb(var(--tint))]" aria-hidden />
                                                    </p>
                                                )}
                                            </Link>

                                            <DraftWave id={first.id} words={first.word_count} label={a.wordCount(first.word_count)} />
                                            <Meta d={first} />

                                            <div className="flex flex-wrap items-center gap-x-3 gap-y-3">
                                                <Link href={`/${locale}/drafts/${first.id}`} className="btn btn-primary group/cta relative z-10">
                                                    {a.continueWriting}
                                                    <ArrowIcon className="h-4 w-4 transition-transform duration-200 group-hover/cta:translate-x-1 motion-reduce:transition-none" />
                                                </Link>
                                                <SoundLine d={first} />
                                                <DraftActions
                                                    id={first.id}
                                                    title={first.title || a.untitled}
                                                    labels={labelsOf(first)}
                                                    className="ml-auto !bg-text/10 !text-text hover:!bg-[rgb(var(--danger))] hover:!text-[rgb(var(--danger-fg))]"
                                                />
                                            </div>
                                        </div>
                                    </article>
                                </Reveal>

                                {/* Grid ที่เหลือ */}
                                {rest.length > 0 && (
                                    <div className="grid gap-x-8 gap-y-14 sm:grid-cols-2 lg:grid-cols-3">
                                        {rest.map((d, i) => (
                                            <Reveal key={d.id} index={i} className="h-full min-w-0">
                                                <TiltArticle
                                                    data-ambient
                                                    data-cover={d.cover_path ?? undefined}
                                                    style={tintStyle(tintOf(d))}
                                                    className="spot-item group relative isolate flex h-full flex-col transition-[opacity,transform] duration-300 ease-[cubic-bezier(.2,.8,.2,1)] hover:-translate-y-1.5 focus-within:-translate-y-1.5 motion-reduce:transition-none motion-reduce:hover:translate-y-0"
                                                >
                                                    <span aria-hidden className="pointer-events-none absolute -inset-3 -z-10 rounded-[28px] bg-[rgb(var(--tint)/.14)] opacity-0 shadow-[0_34px_70px_-34px_rgb(var(--tint)/.95)] ring-1 ring-[rgb(var(--tint)/.5)] backdrop-blur-md transition-opacity duration-300 group-hover:opacity-100 group-focus-within:opacity-100 motion-reduce:transition-none" />
                                                    <div data-tilt className="tilt relative aspect-[4/5] overflow-hidden rounded-[20px] ring-1 ring-text/10">
                                                        <div className="h-full w-full transition-transform duration-700 ease-out group-hover:scale-[1.04] motion-reduce:transition-none motion-reduce:group-hover:scale-100">
                                                            <DraftCover d={d} />
                                                        </div>
                                                        <div className="absolute inset-x-3 top-3 flex items-start justify-between gap-2">
                                                            <span className={GLASS}><span aria-hidden className="h-2 w-2 rounded-full bg-[rgb(var(--tint))]" />{a[stageOf(d.word_count)]}</span>
                                                        </div>
                                                        <span aria-hidden className="tilt-sheen" />
                                                    </div>

                                                    <DraftActions id={d.id} title={d.title || a.untitled} labels={labelsOf(d)} className="!absolute right-3 top-3" />

                                                    <div className="flex flex-1 flex-col gap-3 px-1 pt-4">
                                                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px]">
                                                            {catOf(d) && <span className="inline-flex items-center gap-1.5 font-medium text-text/85"><Dot token={catOf(d)!.color_token} />{nm(catOf(d)!)}</span>}
                                                            {moodsOf(d).map((m) => <span key={m.slug} className={PILL}><Dot token={m.color_token} />{nm(m)}</span>)}
                                                        </div>
                                                        <Link href={`/${locale}/drafts/${d.id}`} className="block after:absolute after:inset-0 after:content-['']">
                                                            <h2 className={`line-clamp-2 break-words font-serif text-xl font-bold leading-[1.4] ${TITLE_HOVER}`}>{d.title || a.untitled}</h2>
                                                            {d.tail && <p className="mt-2 line-clamp-3 whitespace-pre-line text-[15px] italic leading-[1.8] text-text/75">…{d.tail}</p>}
                                                        </Link>
                                                        <div className="mt-auto space-y-3 pt-2">
                                                            <DraftWave id={d.id} words={d.word_count} label={a.wordCount(d.word_count)} />
                                                            <Meta d={d} stage={false} />
                                                            <SoundLine d={d} />
                                                        </div>
                                                    </div>
                                                </TiltArticle>
                                            </Reveal>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </AmbientFeed>
                    </>
                )}
            </div>
        </div>
    )
}