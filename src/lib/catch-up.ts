import { buildNoteContext } from "src/lib/note-context";
import { TaskStatusConfig } from "src/lib/status-config";
import { BaseTask } from "src/types/task";

/** One dated entry under a note's `## Log`, as written in the note. */
export interface LogEntry {
  /** YYYY-MM-DD from the heading, or null when the heading has no date. */
  date: string | null;
  /** Heading text after the date (`— Created`), or the whole heading. */
  title: string;
  /** Everything under the heading, up to the next entry, verbatim. */
  body: string;
  /** 1-based line of the heading in the note, for opening it there. */
  line: number;
}

/** The parts of a note the catch-up tab shows. */
export interface NoteSections {
  /** Body of `## Roadmap`, verbatim, or null when the note has none. */
  roadmap: string | null;
  /** Log entries, newest first. */
  log: LogEntry[];
}

const ROADMAP_HEADING = /^##\s+Roadmap\s*$/i;
const LOG_HEADING = /^##\s+Logs?\s*$/i;
/** A heading that ends a `##` section. */
const SECTION_END = /^#{1,2}\s/;
const ENTRY_HEADING = /^###\s+(.*)$/;
const FENCE = /^\s*(```|~~~)/;
const ISO_DATE = /(\d{4}-\d{2}-\d{2})/;

/** Lines of the note without frontmatter, and the line number of the first. */
function bodyLines(content: string): { lines: string[]; offset: number } {
  const lines = content.split(/\r?\n/);
  if (lines[0]?.trim() !== "---") return { lines, offset: 1 };
  const end = lines.findIndex((line, index) => index > 0 && line === "---");
  if (end === -1) return { lines, offset: 1 };
  return { lines: lines.slice(end + 1), offset: end + 2 };
}

/** Which lines sit inside fenced code blocks (headings there don't count). */
function fencedLines(lines: string[]): boolean[] {
  const fenced: boolean[] = [];
  let open: string | null = null;
  for (const line of lines) {
    const match = line.match(FENCE);
    if (open) {
      fenced.push(true);
      if (match && match[1] === open) open = null;
    } else if (match) {
      fenced.push(true);
      open = match[1];
    } else {
      fenced.push(false);
    }
  }
  return fenced;
}

/** Index range [start, end) of the `##` section's body, or null. */
function findSection(
  lines: string[],
  fenced: boolean[],
  heading: RegExp
): [number, number] | null {
  const start = lines.findIndex(
    (line, index) => !fenced[index] && heading.test(line)
  );
  if (start === -1) return null;
  for (let index = start + 1; index < lines.length; index += 1) {
    if (!fenced[index] && SECTION_END.test(lines[index])) {
      return [start + 1, index];
    }
  }
  return [start + 1, lines.length];
}

function trimBlankLines(lines: string[]): string {
  let start = 0;
  let end = lines.length;
  while (start < end && lines[start].trim() === "") start += 1;
  while (end > start && lines[end - 1].trim() === "") end -= 1;
  return lines.slice(start, end).join("\n");
}

/** Split `[[2026-12-04]] — Reordered analysis` into its date and title. */
export function parseEntryHeading(heading: string): {
  date: string | null;
  title: string;
} {
  const text = heading.trim();
  const match = text.match(ISO_DATE);
  if (!match || match.index === undefined) return { date: null, title: text };
  const rest = text
    .slice(match.index + match[1].length)
    .replace(/^(\|[^\]]*)?\]\]/, "")
    .replace(/^\s*[—–:-]\s*/, "")
    .trim();
  const before = text
    .slice(0, match.index)
    .replace(/\[\[$/, "")
    .replace(/\s*[—–:-]\s*$/, "")
    .trim();
  return { date: match[1], title: [before, rest].filter(Boolean).join(" — ") };
}

/**
 * Order entries newest first. Notes written by the skill keep the newest
 * entry on top, but older notes append at the bottom, so the file order
 * only breaks ties between entries of the same day, read in the direction
 * the note is written in. Undated entries keep their place at the end.
 */
export function sortLogEntries(entries: LogEntry[]): LogEntry[] {
  const dated = entries.filter((entry) => entry.date !== null);
  let ascending = 0;
  let descending = 0;
  for (let index = 1; index < dated.length; index += 1) {
    const previous = dated[index - 1].date!;
    const current = dated[index].date!;
    if (current > previous) ascending += 1;
    if (current < previous) descending += 1;
  }
  const oldestFirst = ascending > descending;
  const position = new Map(entries.map((entry, index) => [entry, index]));
  return [...entries].sort((a, b) => {
    if (a.date === null || b.date === null) {
      if (a.date === b.date) return position.get(a)! - position.get(b)!;
      return a.date === null ? 1 : -1;
    }
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    const order = position.get(a)! - position.get(b)!;
    return oldestFirst ? -order : order;
  });
}

/** Read the roadmap and the dated log entries out of a note's text. */
export function parseNoteSections(content: string): NoteSections {
  const { lines, offset } = bodyLines(content);
  const fenced = fencedLines(lines);

  const roadmapRange = findSection(lines, fenced, ROADMAP_HEADING);
  const roadmapText = roadmapRange
    ? trimBlankLines(lines.slice(roadmapRange[0], roadmapRange[1]))
    : null;

  const log: LogEntry[] = [];
  const logRange = findSection(lines, fenced, LOG_HEADING);
  if (logRange) {
    let current: { heading: string; line: number; start: number } | null = null;
    const close = (end: number) => {
      if (!current) return;
      const { date, title } = parseEntryHeading(current.heading);
      log.push({
        date,
        title,
        body: trimBlankLines(lines.slice(current.start, end)),
        line: current.line,
      });
    };
    for (let index = logRange[0]; index < logRange[1]; index += 1) {
      const match = fenced[index] ? null : lines[index].match(ENTRY_HEADING);
      if (!match) continue;
      close(index);
      current = { heading: match[1], line: index + offset, start: index + 1 };
    }
    close(logRange[1]);
  }

  return {
    roadmap: roadmapText ? roadmapText : null,
    log: sortLogEntries(log),
  };
}

/** The notes the catch-up tab stacks: the path down to a task, its children. */
export interface CatchUpChain {
  /** Project first, the focused task last. */
  path: BaseTask[];
  /** Parents of the focused task other than the home parent. */
  otherParents: BaseTask[];
  /** The focused task's direct subtasks. */
  children: BaseTask[];
}

/**
 * The chain for `taskId`, or null when it is not a known task. The path
 * follows the home (first) parent, or `viaParentId` when that is one of the
 * task's parents; the parents not followed are listed in `otherParents`.
 */
export function buildCatchUpChain(
  taskId: string,
  tasks: BaseTask[],
  statuses: TaskStatusConfig[],
  viaParentId: string | null = null
): CatchUpChain | null {
  const context = buildNoteContext(taskId, tasks, statuses, {
    requireRelations: false,
  });
  if (!context) return null;
  const parents = context.ancestors.length
    ? [context.ancestors[context.ancestors.length - 1], ...context.otherParents]
    : [];
  const via = parents.find((parent) => parent.id === viaParentId);
  if (!via || via === parents[0]) {
    return {
      path: [...context.ancestors, context.task],
      otherParents: context.otherParents,
      children: context.children,
    };
  }
  const viaChain = buildCatchUpChain(via.id, tasks, statuses);
  const viaPath = (viaChain?.path ?? [via]).filter(
    (task) => task.id !== context.task.id
  );
  return {
    path: [...viaPath, context.task],
    otherParents: parents.filter((parent) => parent !== via),
    children: context.children,
  };
}

/**
 * Subtasks with the most recent log entry first; subtasks without a dated
 * entry keep their order at the end.
 */
export function sortByLatestEntry(
  tasks: BaseTask[],
  latestDate: (_task: BaseTask) => string | null
): BaseTask[] {
  const position = new Map(tasks.map((task, index) => [task.id, index]));
  return [...tasks].sort((a, b) => {
    const dateA = latestDate(a);
    const dateB = latestDate(b);
    if (dateA !== dateB) {
      if (dateA === null) return 1;
      if (dateB === null) return -1;
      return dateA < dateB ? 1 : -1;
    }
    return position.get(a.id)! - position.get(b.id)!;
  });
}

export interface EntryAge {
  unit: "today" | "yesterday" | "days" | "weeks" | "months";
  count: number;
}

/** How long ago an entry was written, or null for a future date. */
export function describeEntryAge(date: string, today: string): EntryAge | null {
  const toDay = (iso: string) => {
    const [year, month, day] = iso.split("-").map(Number);
    return Date.UTC(year, month - 1, day) / 86_400_000;
  };
  const days = Math.round(toDay(today) - toDay(date));
  if (!Number.isFinite(days) || days < 0) return null;
  if (days === 0) return { unit: "today", count: 0 };
  if (days === 1) return { unit: "yesterday", count: 1 };
  if (days < 14) return { unit: "days", count: days };
  if (days < 60) return { unit: "weeks", count: Math.floor(days / 7) };
  return { unit: "months", count: Math.floor(days / 30) };
}

/**
 * Log panes open side by side on one card, as indexes into the newest-first
 * entries, left to right. Opening an earlier entry puts it on the right, so
 * the latest entry stays next to the roadmap and the row reads newest first.
 * Null when there is no earlier entry.
 */
export function openEarlierPane(
  panes: number[],
  total: number
): number[] | null {
  const next = Math.max(-1, ...panes) + 1;
  if (next >= total) return null;
  return [...panes, next];
}

/** Zoom range of the catch-up tab, as a scale factor. */
export const CATCH_UP_ZOOM_MIN = 0.3;
export const CATCH_UP_ZOOM_MAX = 2;

/** Keep a zoom factor in range, rounded to whole percent. */
export function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  const clamped = Math.min(
    CATCH_UP_ZOOM_MAX,
    Math.max(CATCH_UP_ZOOM_MIN, zoom)
  );
  return Math.round(clamped * 100) / 100;
}

/**
 * Zoom after one Ctrl+wheel event. Scales by the wheel distance, so a mouse
 * notch (about 100) steps about 20% and a trackpad pinch moves smoothly.
 */
export function zoomFromWheel(zoom: number, deltaY: number): number {
  return clampZoom(zoom * Math.exp(-deltaY * 0.002));
}

/**
 * Where an element's top should sit after zooming from `from` to `to`, so
 * the point under the pointer stays under it. Positions are relative to
 * the scroll container's top edge.
 */
export function anchoredElementTop(
  pointer: number,
  elementTop: number,
  from: number,
  to: number
): number {
  return pointer - ((pointer - elementTop) * to) / from;
}

/** Plain-text catch-up for agents: the same chain the tab shows. */
export function renderCatchUpText(
  chain: CatchUpChain,
  sectionsOf: (_task: BaseTask) => NoteSections,
  titleOf: (_task: BaseTask) => string,
  { entries = 1 }: { entries?: number } = {}
): string {
  const out: string[] = [];
  const focused = chain.path[chain.path.length - 1];
  const block = (task: BaseTask, label: string, count: number) => {
    const sections = sectionsOf(task);
    out.push(`=== ${label}: ${titleOf(task)} (${task.link || task.id})`);
    if (sections.roadmap) out.push("## Roadmap", sections.roadmap);
    const shown = sections.log.slice(0, count);
    if (shown.length === 0) out.push("(no log entries)");
    for (const entry of shown) {
      const heading = [entry.date, entry.title].filter(Boolean).join(" — ");
      out.push(`### ${heading}`);
      if (entry.body) out.push(entry.body);
    }
    if (sections.log.length > shown.length) {
      out.push(`(${sections.log.length - shown.length} older entries)`);
    }
    out.push("");
  };
  chain.path.forEach((task, index) => {
    const label =
      task === focused ? "Focused" : index === 0 ? "Project" : "Parent";
    block(task, label, entries);
  });
  if (chain.otherParents.length > 0) {
    out.push(`Also under: ${chain.otherParents.map(titleOf).join(", ")}`, "");
  }
  for (const child of chain.children) block(child, "Subtask", 1);
  return out.join("\n").trimEnd();
}
