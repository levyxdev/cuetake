import fs from 'node:fs/promises';
import { join } from 'node:path';
import { few, ffmpeg, lengthOf, run } from './ffmpeg.js';

/**
 * Where a Film finds music it may use (ADR 0025): a search of public libraries, a few pages at a time, and the
 * download of the tracks chosen from it, each kept with its license and the credit it asks for. CueTake ships no
 * music and no list of it. A library is { name, hosts, search }: `search` takes the words asked for and gives
 * tracks { id, title, artist, about, note, bpm, length, page, url, license, terms, credit }, null for what it does not
 * say; `about` is its genre, feel and instruments, `note` what its composer says it is for.
 */

const AGENT = { 'User-Agent': 'cuetake' };
async function ask(url, seconds = 30) {
  const response = await fetch(url, { headers: AGENT, signal: AbortSignal.timeout(seconds * 1000) });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`${new URL(url).host} answered ${response.status}`);
  return response;
}
/** Whether `text` has a word that starts with `word`: calm is in calming. */
const carries = (text, word) => new RegExp(`(?<![\\p{L}\\p{N}])${word.replace(/[^\p{L}\p{N}]/gu, '\\$&')}`, 'iu').test(text);
const secondsOf = parts => parts.reduce((sum, part) => sum * 60 + Number(part ?? 0), 0);

/** The tracks a Mixkit page lists, as its structured data tells them, `about` with the genres, moods, instruments and tags its cards show. */
export function mixkitTracks(html, page) {
  // A card's tags end where it tells the length: after the last card come the site's own menus.
  const cards = new Map(html.split('data-audio-player-item-id-value="').slice(1).map(card => [card.match(/^\d+/)?.[0], [...card.split('music-preview__meta-time')[0].matchAll(/href="\/free-stock-music\/[^"]*">([^<]+)<\/a>/g)].map(([, tag]) => tag.trim().replaceAll('&amp;', '&'))]));
  const lists = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].flatMap(([, json]) => JSON.parse(json)['@graph'] ?? []);
  return lists.filter(item => item['@type'] === 'ItemList').flatMap(item => item.itemListElement).filter(item => item['@type'] === 'MusicRecording').map(track => ({
    id: `mixkit-${track.url.match(/(\d+)\.mp3$/)?.[1]}`, title: track.name, artist: track.byArtist, about: [...new Set([track.genre, ...cards.get(track.url.match(/(\d+)\.mp3$/)?.[1]) ?? []])].join(', '), note: null, bpm: null,
    length: secondsOf(track.duration.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/).slice(1)), page, url: track.url, license: track.license,
    terms: 'free in videos on the web and social media, ads included; not on TV or radio, in games or on discs', credit: null,
  }));
}

const mixkit = {
  name: 'Mixkit', hosts: ['assets.mixkit.co'],
  // Its search takes one word, and leads to the page of that mood, genre, instrument or theme.
  async search(words) {
    const pages = await Promise.all(words.map(async word => {
      const response = await ask(`https://mixkit.co/free-stock-music/discover/${encodeURIComponent(word)}/`);
      return response ? mixkitTracks(await response.text(), response.url).map(track => ({ ...track, words: [word, ...words.filter(other => other !== word && carries(track.about, other))] })) : [];
    }));
    // The first of each word's page, then the second of each, so that no word crowds out another.
    const found = new Map(), ranked = Array.from({ length: Math.max(0, ...pages.map(page => page.length)) }, (_, i) => pages.flatMap(page => page[i] ?? [])).flat();
    // A page shows only some of a track's tags, others on each page.
    const both = (a = [], b) => [...new Set([...a, ...b])];
    for (const track of ranked) { const before = found.get(track.id); found.set(track.id, { ...track, about: both(before?.about.split(', '), track.about.split(', ')).join(', '), words: both(before?.words, track.words) }); }
    return [...found.values()];
  },
};

const incompetech = {
  name: 'incompetech', hosts: ['incompetech.com'],
  async search(words) {
    const root = 'https://incompetech.com/music/royalty-free/', [pieces, genres] = await Promise.all(['pieces.json', 'genre.json'].map(async file => (await ask(root + file)).json()));
    return incompetechTracks(pieces, genres, words);
  },
};

/** The pieces of incompetech's catalogue that carry any of `words`, the newest first. */
export function incompetechTracks(pieces, genres, words) {
  const named = new Map(genres.map(({ id, genre }) => [String(id), genre]));
  return pieces.filter(piece => piece.url && /\/by\/4\.0/.test(piece.license)).sort((a, b) => b.uploaded.localeCompare(a.uploaded)).map(piece => {
    const about = [named.get(String(piece.genre)), piece.feel, piece.instruments].filter(Boolean).join('; '), text = `${piece.title} ${about} ${piece.description ?? ''}`;
    return {
      id: `incompetech-${piece.isrc}`, title: piece.title, artist: 'Kevin MacLeod', about, note: (piece.description ?? '').replace(/\s+/g, ' ').trim() || null, bpm: Number(piece.bpm) || null, length: secondsOf(piece.length.split(':')),
      page: 'https://incompetech.com/music/royalty-free/music.html', url: piece.url, license: piece.license, terms: 'free anywhere, with its credit where the video is published', credit: piece.credit,
      words: words.filter(word => carries(text, word)),
    };
  }).filter(track => track.words.length);
}

const LIBRARIES = [mixkit, incompetech];
// A few pages of a library at a time is what a person browses.
const MOST_WORDS = 5, SHOWN = 10, MOST_FETCHED = 12;

const listFile = out => join(out, 'tracks.json');
/** The tracks found into the folder `out` so far, by id. */
async function readTracks(out) {
  try { return JSON.parse(await fs.readFile(listFile(out), 'utf8')); } catch (error) { if (error.code === 'ENOENT') return {}; throw error; }
}
const writeTracks = async (out, tracks) => { await fs.mkdir(out, { recursive: true }); await fs.writeFile(listFile(out), `${JSON.stringify(tracks, null, 2)}\n`); };

/**
 * Searches the libraries for music that `words` describe, and adds what it finds to `out`/tracks.json. The tracks
 * that carry most of the words come first, of each library, those whose genre, feel or instruments do before those
 * whose title or note does; `unmatched` are the words no track carries; `bpm`, [from, to], leaves out those of another tempo
 * where the library tells it, and `missing` names a library that did not answer.
 */
export async function findMusic(words, out, { bpm, libraries = LIBRARIES } = {}) {
  const asked = [...new Set(words.flatMap(word => word.toLowerCase().split(/[\s,]+/)).filter(Boolean))];
  if (!asked.length || asked.length > MOST_WORDS) throw new Error(`film find takes 1 to ${MOST_WORDS} single words, and a phrase counts as its words, such as: calm minimal electronic`);
  const told = track => track.words.filter(word => carries(track.about, word)).length;
  const answers = await Promise.all(libraries.map(async library => {
    try {
      const tracks = await library.search(asked);
      const fits = tracks.filter(track => !bpm || !track.bpm || (track.bpm >= bpm[0] && track.bpm <= bpm[1]));
      return { tracks: fits.sort((a, b) => b.words.length - a.words.length || told(b) - told(a)).slice(0, SHOWN).map(track => ({ ...track, library: library.name })) };
    } catch (error) { return { tracks: [], missing: `${library.name}: ${error.message}` }; }
  }));
  const tracks = answers.flatMap(answer => answer.tracks), missing = answers.flatMap(answer => answer.missing ?? []);
  if (missing.length === libraries.length) throw new Error(`No library answered. ${missing.join('; ')}`);
  const unmatched = asked.filter(word => !tracks.some(track => track.words.includes(word)));
  const known = await readTracks(out);
  for (const { words: _, ...track } of tracks) known[track.id] = track;
  if (tracks.length) await writeTracks(out, known);
  return { tracks: tracks.map(({ id, title, artist, about, note, bpm: tempo, length, words: carries, credit }) => ({ id, title, artist, about, note, bpm: tempo, length, words: carries, credit: Boolean(credit) })), ...(unmatched.length && { unmatched }), ...(missing.length && { missing }) };
}

// The tag a downloaded track carries what its library tells of it in, so that a copy under another name still tells them.
const NOTE = 'cuetake';
/** Downloads one track to `file`, unless it is there. */
async function download(track, file, libraries) {
  const url = new URL(track.url);
  if (url.protocol !== 'https:' || !libraries.some(library => library.hosts.includes(url.host))) throw new Error(`${track.url} is not a file of a library film find knows`);
  if (await fs.stat(file).catch(() => null)) return;
  // Some of these servers send a few megabytes a minute.
  const response = await ask(url, 240), part = `${file}.part`, tagged = `${file}.tagged`, { title, artist, about, note, terms, credit, bpm } = track;
  if (!response) throw new Error(`it is gone from ${url.host}`);
  try {
    await fs.writeFile(part, Buffer.from(await response.arrayBuffer()));
    if (!(await lengthOf(part).catch(() => 0) > 0)) throw new Error(`${url} is not a sound`);
    await ffmpeg('-i', part, '-map', '0:a', '-c', 'copy', '-metadata', `${NOTE}=${JSON.stringify({ title, artist, about, note, terms, credit, bpm })}`, '-f', 'mp3', tagged);
    await fs.rename(tagged, file);
  } finally { await Promise.all([part, tagged].map(path => fs.rm(path, { force: true }))); }
}

/** Downloads tracks that findMusic found into `out`, and tells each one's file, license and credit; `failed` names those that did not arrive. */
export async function fetchMusic(ids, out, { libraries = LIBRARIES } = {}) {
  const tracks = await readTracks(out), unknown = ids.filter(id => !tracks[id]);
  if (unknown.length) throw new Error(`${listFile(out)} has no track ${unknown.join(', ')}: search with film find first`);
  if (ids.length > MOST_FETCHED) throw new Error(`film fetch takes ${MOST_FETCHED} tracks at most: choose by what film find tells of them`);
  const failed = [], fetched = (await few(ids.map(id => async () => {
    const track = tracks[id], name = `${track.title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')}-${id.replace(/[^\w-]/g, '')}.mp3`;
    try { await download(track, join(out, name), libraries); } catch (error) { failed.push(`${id}: ${error.message}`); return null; }
    const { title, artist, license, terms, credit } = track;
    return { file: join(out, name), title, artist, license, terms, credit };
  }))).filter(Boolean);
  if (!fetched.length) throw new Error(`No track arrived. ${failed.join('; ')}`);
  return { tracks: fetched, ...(failed.length && { failed }) };
}

/** What `file`, music that fetchMusic brought, carries of its library: { title, artist, about, note, terms, credit, bpm }, wherever it was moved; null for other music. */
export async function trackOf(file) {
  const { format: { tags = {} } } = JSON.parse((await run('ffprobe', ['-v', 'error', '-show_entries', 'format_tags', '-of', 'json', file])).out);
  return tags[NOTE] ? JSON.parse(tags[NOTE]) : null;
}
