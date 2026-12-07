import fs from "node:fs";
import path from "node:path";
import { parse as parseYaml } from "yaml";
import { getAuthor } from "./authors";
import { chains, roadmap, site, weekPlace, weeks, type ChainId, type Week } from "./site";

/** Splits a file into its YAML frontmatter (between the opening `---` lines) and the body after it. */
export function parseFrontmatter(raw: string): { data: Record<string, unknown>; content: string } {
  const m = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(raw);
  if (!m) return { data: {}, content: raw };
  const data = parseYaml(m[1]) ?? {};
  if (typeof data !== "object" || Array.isArray(data)) throw new Error("frontmatter must be a YAML mapping");
  return { data: data as Record<string, unknown>, content: raw.slice(m[0].length) };
}

const POSTS_DIR = path.join(process.cwd(), "content", "posts");

export type PostMeta = {
  slug: string;
  title: string;
  subtitle: string;
  date: string;
  series: number;
  roadmap: number[];
  chain?: ChainId;
  tags: string[];
  summary: string;
  cover?: string;
  /** Id of the original author in content/authors.json; Git history fills in who updated it. */
  author?: string;
  /** Which animated thumbnail to draw on cards. */
  thumb?: Thumb;
  readingMinutes: number;
};

export const THUMBS = ["journey", "origins", "shield", "lookup", "ids", "handshake", "headers", "ports", "tree", "climb", "lock", "deps", "gateway", "balance", "edge", "run", "isolate", "cache", "weight", "names", "volume", "compose", "query", "btree", "wal", "row", "deadlock", "pool", "replica", "audit"] as const;
export type Thumb = (typeof THUMBS)[number];

export type Post = PostMeta & { source: string };

function fail(slug: string, msg: string): never {
  throw new Error(`content/posts/${slug}/index.mdx: ${msg}`);
}

/** Words of prose only: code, JSX and frontmatter don't count towards reading time. */
export function readingMinutes(source: string) {
  const prose = source
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/[#*_`>|-]/g, " ");
  const words = prose.split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 220));
}

function loadPost(slug: string): Post {
  const raw = fs.readFileSync(path.join(POSTS_DIR, slug, "index.mdx"), "utf8");
  const { data, content } = parseFrontmatter(raw);

  for (const key of ["title", "subtitle", "date", "series", "roadmap", "summary"]) {
    if (data[key] === undefined || data[key] === "") fail(slug, `missing frontmatter "${key}"`);
  }
  const series = Number(data.series);
  if (!Number.isInteger(series) || series < 1 || series > 5) fail(slug, `"series" must be 1–5`);
  if (!Array.isArray(data.roadmap)) fail(slug, `"roadmap" must be a list of item numbers`);
  const chain = data.chain === undefined ? undefined : String(data.chain);
  if (chain && !chains.some((c) => c.id === chain)) fail(slug, `unknown chain "${chain}"`);
  const tags = (Array.isArray(data.tags) ? data.tags : []).map((t: unknown) => String(t));
  for (const t of tags) if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(t)) fail(slug, `tag "${t}" must be lowercase-kebab-case`);
  const date = new Date(String(data.date));
  if (Number.isNaN(date.getTime())) fail(slug, `invalid date "${String(data.date)}"`);
  const thumb = data.thumb === undefined ? undefined : String(data.thumb);
  if (thumb && !THUMBS.includes(thumb as Thumb)) fail(slug, `"thumb" must be one of ${THUMBS.join(", ")}`);
  const author = data.author === undefined ? undefined : String(data.author);
  if (author && !getAuthor(author)) fail(slug, `unknown author "${author}" (add them to content/authors.json)`);

  return {
    slug,
    title: String(data.title),
    subtitle: String(data.subtitle),
    date: date.toISOString().slice(0, 10),
    series,
    roadmap: data.roadmap.map(Number),
    chain: chain as ChainId | undefined,
    tags,
    summary: String(data.summary),
    cover: data.cover === undefined ? undefined : String(data.cover),
    author,
    thumb: thumb as Thumb | undefined,
    readingMinutes: readingMinutes(content),
    source: content,
  };
}

let cache: Post[] | null = null;

/** Every post, newest first. */
export function getAllPosts(): Post[] {
  // Cache across a build, but re-read in development so edits to posts show up on refresh.
  if (cache && process.env.NODE_ENV === "production") return cache;
  const slugs = fs.existsSync(POSTS_DIR)
    ? fs.readdirSync(POSTS_DIR).filter((d) => fs.existsSync(path.join(POSTS_DIR, d, "index.mdx")))
    : [];
  // Posts published on the same day sort by their place in the weekly plan, later ones first.
  const order = (p: Post) => weekPlace(p.slug)?.day.day ?? 0;
  cache = slugs.map(loadPost).sort((a, b) => b.date.localeCompare(a.date) || order(b) - order(a) || a.slug.localeCompare(b.slug));
  return cache;
}

export const getPost = (slug: string) => getAllPosts().find((p) => p.slug === slug);

/** Live: published. Writing: the next post due in the current week. Soon: everything after it. */
export type DayStatus = "live" | "writing" | "soon";

const isOut = (slug?: string) => Boolean(slug && getPost(slug));

/** The week being written: the first with a post still to come, or the last one once everything is out. */
export const getCurrentWeek = (): Week => weeks.find((w) => w.days.some((d) => !isOut(d.slug))) ?? weeks[weeks.length - 1];

/** A week's days in reading order, each with its post (once published) and its status. */
export function weekProgress(week: Week) {
  // Posts are written one at a time, in order: the first one missing from the current week is in progress.
  const writing = week === getCurrentWeek() ? week.days.findIndex((d) => !isOut(d.slug)) : -1;
  const days = week.days.map((d, i) => {
    const post = d.slug ? getPost(d.slug) : undefined;
    const status: DayStatus = post ? "live" : i === writing ? "writing" : "soon";
    return { ...d, post, status };
  });
  return { days, live: days.filter((d) => d.post).length };
}

export const postsInSeries = (n: number) => getAllPosts().filter((p) => p.series === n);

export const postsWithTag = (tag: string) => getAllPosts().filter((p) => p.tags.includes(tag));

export function getAllTags() {
  const counts = new Map<string, number>();
  for (const p of getAllPosts()) for (const t of p.tags) counts.set(t, (counts.get(t) ?? 0) + 1);
  return [...counts.entries()].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

/** The published post covering a roadmap item, if any. */
export const postForRoadmapItem = (n: number) => getAllPosts().find((p) => p.roadmap.includes(n));

/** Roadmap items of a series with the post that covers each one. */
export const seriesRoadmap = (n: number) =>
  roadmap.filter((r) => r.series === n).map((r) => ({ ...r, post: postForRoadmapItem(r.n) }));

export function paginate<T>(items: T[], page: number) {
  const pages = Math.max(1, Math.ceil(items.length / site.pageSize));
  return { items: items.slice((page - 1) * site.pageSize, page * site.pageSize), page, pages };
}

/**
 * Params for an optional catch-all `[[...page]]` route: page 1 lives at the
 * bare URL, later pages at `.../page/<n>/`.
 */
export function pageParams(count: number) {
  const pages = Math.max(1, Math.ceil(count / site.pageSize));
  return Array.from({ length: pages }, (_, i) => (i === 0 ? [] : ["page", String(i + 1)]));
}

/** Parses `[[...page]]` params; returns null for anything that isn't a valid page. */
export function parsePage(segments: string[] | undefined) {
  if (!segments || segments.length === 0) return 1;
  if (segments.length === 2 && segments[0] === "page" && /^\d+$/.test(segments[1])) {
    const n = Number(segments[1]);
    return n >= 2 ? n : null;
  }
  return null;
}

export const formatDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

