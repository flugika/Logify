// Place at apps/web/src/features/music/lib/parse-title.test.ts
import { describe, it, expect } from 'vitest'
import { parseTitle } from './parse-title'

describe('parseTitle', () => {
    it.each([
        ['Artist - Song (Official MV)', 'Artist', 'Song'],
        ['Artist - Song [Official Video]', 'Artist', 'Song'],
        ['Artist - Song (Lyrics)', 'Artist', 'Song'],
        ['Artist - Song (Official Audio)', 'Artist', 'Song'],
        ['Artist - Song 【MV】', 'Artist', 'Song'],
        ['ศิลปิน - ชื่อเพลง', 'ศิลปิน', 'ชื่อเพลง'],
        ['ศิลปิน – ชื่อเพลง (Official MV)', 'ศิลปิน', 'ชื่อเพลง'],
        ['Artist — Song', 'Artist', 'Song'],
    ])('UT-TITLE-01 %j -> artist %j, song %j', (raw, artist, song) => {
        const r = parseTitle(raw)
        expect(r.artist).toBe(artist)
        expect(r.song).toBe(song)
    })

    it('UT-TITLE-02 extra dashes stay in the song name', () => {
        expect(parseTitle('A - B - C')).toMatchObject({ artist: 'A', song: 'B - C' })
    })
    it('UT-TITLE-03 hyphen without spaces is not a separator', () => {
        expect(parseTitle('Spider-Man')).toMatchObject({ artist: '', song: 'Spider-Man' })
    })
    it('UT-TITLE-04 "Thai | English" splits into song + subSong', () => {
        expect(parseTitle('Artist - ชื่อไทย | English Title')).toMatchObject({ artist: 'Artist', song: 'ชื่อไทย', subSong: 'English Title' })
    })
    it('UT-TITLE-05 non-noise brackets are kept', () => {
        expect(parseTitle('Artist - Song (Remix)').song).toBe('Song (Remix)')
    })
    it('UT-TITLE-06 no dash: artist falls back to the channel name (Topic / VEVO suffix removed)', () => {
        expect(parseTitle('Song', 'Artist - Topic').artist).toBe('Artist')
        expect(parseTitle('Song', 'ArtistVEVO').artist).toBe('Artist')
        expect(parseTitle('Song', 'Plain Channel').artist).toBe('Plain Channel')
    })
    it('UT-TITLE-07 no dash and no channel: artist is empty, song is the cleaned title', () => {
        expect(parseTitle('Song (Official MV)')).toMatchObject({ artist: '', song: 'Song' })
        expect(parseTitle('Song', null).artist).toBe('')
    })
    it('UT-TITLE-08 collapses repeated whitespace and trims', () => {
        expect(parseTitle('  Artist   -   Song   ')).toMatchObject({ artist: 'Artist', song: 'Song' })
    })
    it('UT-TITLE-09 empty input does not throw', () => {
        expect(parseTitle('')).toMatchObject({ artist: '', song: '' })
    })
    it('UT-TITLE-10 a title consisting only of noise does not throw', () => {
        expect(() => parseTitle('[Official Video]')).not.toThrow()
    })
    it.each([
        ['Artist - Song (feat. Guest)', 'Artist feat. Guest', 'Song'],
        ['Artist - Song ft. Guest (Official MV)', 'Artist feat. Guest', 'Song'],
        ['Artist feat. Guest - Song', 'Artist feat. Guest', 'Song'],
    ])('UT-TITLE-11 %j keeps the featured artist with the artist', (raw, artist, song) => {
        expect(parseTitle(raw)).toMatchObject({ artist, song })
    })
    it.each(['Song (Live at Wembley)', 'Song (Ghost)', 'Song (Alive)'])('UT-TITLE-12 keeps %j', (song) => {
        expect(parseTitle(`Artist - ${song}`).song).toBe(song)
    })
})