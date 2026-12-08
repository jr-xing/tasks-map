import type { Node } from "reactflow";
import { getStatusCategory } from "src/lib/branch-model";
import type { LogEntry, NoteSections } from "src/lib/catch-up";
import type { NodeDimensions } from "src/lib/layout/dimensions";
import type { TaskStatusConfig } from "src/lib/status-config";
import type { BaseTask } from "src/types/base-task";
import type { TaskNodeData } from "src/types/task";

/*
 * Note cards: in a focused map, each open task note can show its roadmap
 * and latest log entry in a small card under its task card (or beside it,
 * where edges leave from the bottom). The layout reserves the space, so
 * note cards never cover other cards. Sizes are estimated here and applied
 * to the card exactly, so the layout and the rendered card agree.
 */

/** Space between a task card and the note card under it. */
export const NOTE_CARD_GAP = 6;
/** The same space when the card's fold button sits on its bottom edge. */
export const NOTE_CARD_GAP_UNDER_BADGE = 16;
/** Space between a task card and the note card beside it. */
export const NOTE_CARD_GAP_BESIDE = 12;
/**
 * Extra room kept under a note card, so the next card down sits clearly
 * farther from it than its own task card does.
 */
export const NOTE_CARD_AFTER = 12;
/** How far a note card under its task sits in from the task's left edge. */
export const NOTE_CARD_INDENT = 22;
/** Note card width, in px (set by the user; independent of the task card). */
export const NOTE_CARD_WIDTH_DEFAULT = 240;
export const NOTE_CARD_WIDTH_MIN = 160;
export const NOTE_CARD_WIDTH_MAX = 640;
export const NOTE_CARD_WIDTH_STEP = 20;
/** Padding and border, top and bottom together. */
export const NOTE_CARD_FRAME_Y = 16;
/** Padding and border, left and right together. */
export const NOTE_CARD_FRAME_X = 20;
/** Gap (with its divider) between the roadmap and the log entry. */
export const NOTE_CARD_SECTION_GAP = 8;

export const NOTE_CARD_FONT_SIZE_DEFAULT = 11;
export const NOTE_CARD_FONT_SIZE_MIN = 8;
export const NOTE_CARD_FONT_SIZE_MAX = 14;
/** Lines each section may take before it fades out; 0 shows it all. */
export const NOTE_CARD_LINE_OPTIONS = [6, 10, 20, 0] as const;
export const NOTE_CARD_MAX_LINES_DEFAULT = 10;

/** A blank line between paragraphs renders as a small gap, not a line. */
const BLANK_LINE = 0.3;

export type NoteCardSide = "below" | "right";

/** Text metrics of a note card at one font size, in px. */
export interface NoteCardMetrics {
  fontSize: number;
  lineHeight: number;
  /** Section label line ("Roadmap", the entry's date) plus its margin. */
  labelHeight: number;
  /** Average character width. */
  charWidth: number;
  /** Padding of one list level. */
  listIndent: number;
  /** Margin Obsidian gives every list item (its marker or checkbox sits in it). */
  itemIndent: number;
}

/** Keep a font size in range, in half-pixel steps. */
export function clampNoteCardFontSize(size: number): number {
  if (!Number.isFinite(size)) return NOTE_CARD_FONT_SIZE_DEFAULT;
  const clamped = Math.min(
    NOTE_CARD_FONT_SIZE_MAX,
    Math.max(NOTE_CARD_FONT_SIZE_MIN, size)
  );
  return Math.round(clamped * 2) / 2;
}

/**
 * Metrics at `fontSize`, scaled from those measured at 11px: 15px lines,
 * 5.65px characters (with word wrapping; 0.15px of it unscaled, as small
 * text renders relatively wider), and per list level a 16px padding plus
 * Obsidian's 21.4px item margin (bullets, numbers and checkboxes alike).
 * The stylesheet uses the same scale. Calibrated on real notes from 8.5px
 * to 14px and 240px to 640px wide, shown in full. This is only the first
 * guess: once a card renders, its measured height replaces it.
 */
export function getNoteCardMetrics(fontSize: number): NoteCardMetrics {
  const size = clampNoteCardFontSize(fontSize);
  const scale = size / 11;
  const lineHeight = Math.round(size * (15 / 11));
  return {
    fontSize: size,
    lineHeight,
    labelHeight: lineHeight + 2,
    charWidth: 5.5 * scale + 0.15,
    listIndent: 16 * scale,
    itemIndent: 21.4 * scale,
  };
}

/** What a note card shows: the roadmap and the newest log entry. */
export interface NoteCardContent {
  roadmap: string | null;
  entry: LogEntry | null;
}

export interface NoteCardSection {
  kind: "roadmap" | "entry";
  /** Entry date (YYYY-MM-DD) or null; always null for the roadmap. */
  date: string | null;
  /** Entry heading after the date; empty for the roadmap. */
  title: string;
  /** Raw note text, rendered as markdown. */
  markdown: string;
  /** Height kept for the rendered text; longer text fades out. */
  bodyHeight: number;
  /** The text is longer than the space kept for it. */
  clipped: boolean;
  /** Identifies this text at this width and size, to report its height. */
  measureKey: string;
}

export interface NoteCardData {
  /** Note path, for rendering links and opening the note. */
  sourcePath: string;
  side: NoteCardSide;
  width: number;
  height: number;
  /** Space between the task card and the note card. */
  gap: number;
  /** Room kept after the note card (below it only). */
  after: number;
  fontSize: number;
  lineHeight: number;
  sections: NoteCardSection[];
}

export interface NoteCardOptions {
  /** Note card width, in px. */
  width?: number;
  side: NoteCardSide;
  sourcePath: string;
  fontSize?: number;
  /** Lines per section before it fades out; 0 shows everything. */
  maxLines?: number;
  /** The card's fold button sits on its bottom edge. */
  badgeBelow?: boolean;
  /** Rendered section heights, used in place of the estimate. */
  measures?: NoteCardMeasures;
}

/** The roadmap and newest entry of a note, or null when it has neither. */
export function getNoteCardContent(
  sections: NoteSections | undefined
): NoteCardContent | null {
  if (!sections) return null;
  const entry = sections.log[0] ?? null;
  if (!sections.roadmap && !entry) return null;
  return { roadmap: sections.roadmap, entry };
}

/** Open note tasks get a note card; done and canceled ones do not. */
export function canShowNoteCard(
  task: BaseTask,
  statuses: TaskStatusConfig[]
): boolean {
  return (
    task.type === "note" &&
    !!task.link &&
    getStatusCategory(task.status, statuses) !== "closed"
  );
}

/**
 * Stand-in for the status icon TaskNotes puts before a link to a task note
 * (about two characters and a space). Other links get it too: erring wide.
 */
const LINK_ICON = "ii ";

/** Bold text runs about 10% wider: pad each bold word to match. */
function widenBold(text: string): string {
  return text.replace(
    /\S+/g,
    (word) => word + "i".repeat(Math.ceil(word.length / 10))
  );
}

/** Markdown reduced to roughly the text it renders, for measuring. */
function visibleText(line: string): string {
  return line
    .replace(/!?\[\[[^\]|]*\|([^\]]*)\]\]/g, `${LINK_ICON}$1`)
    .replace(/!?\[\[([^\]]*)\]\]/g, (_match, target: string) => {
      const name = target.split("#")[0].split("/").pop() ?? target;
      return LINK_ICON + (name || target);
    })
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\*\*([^*]+)\*\*|__([^_]+)__/g, (_match, a?: string, b?: string) =>
      widenBold(a ?? b ?? "")
    )
    .replace(/(\*\*|__|==|~~|`)/g, "");
}

const LIST_ITEM = /^(\s*)([-*+]|\d+[.)])\s+(\[.\]\s+)?/;
const HEADING = /^#{1,6}\s+/;
const QUOTE = /^>\s?/;
const FENCE = /^\s*(```|~~~)/;

/** Lines `text` takes when wrapped at word breaks, `perLine` characters wide. */
function wrappedLines(text: string, perLine: number): number {
  let lines = 1;
  let used = 0;
  for (const word of text.split(/\s+/)) {
    if (!word) continue;
    const needed = used === 0 ? word.length : used + 1 + word.length;
    if (needed <= perLine) {
      used = needed;
      continue;
    }
    if (used > 0) lines += 1;
    // A word longer than a line breaks inside it.
    lines += Math.floor((word.length - 1) / perLine);
    used = ((word.length - 1) % perLine) + 1;
  }
  return lines;
}

/** Rendered lines a markdown block takes in a column `width` px wide. */
export function estimateMarkdownLines(
  markdown: string,
  width: number,
  metrics: NoteCardMetrics = getNoteCardMetrics(NOTE_CARD_FONT_SIZE_DEFAULT)
): number {
  const { charWidth, listIndent, itemIndent } = metrics;
  let lines = 0;
  let pendingBlank = false;
  let fenced = false;
  // Indents of the list items open around the current line: its nesting.
  const openItems: number[] = [];
  for (const raw of markdown.split(/\r?\n/)) {
    if (FENCE.test(raw)) {
      fenced = !fenced;
      continue;
    }
    if (fenced) {
      lines += 1;
      continue;
    }
    if (raw.trim() === "") {
      pendingBlank = lines > 0;
      continue;
    }
    if (pendingBlank) lines += BLANK_LINE;
    pendingBlank = false;

    let text = raw;
    let indent = 0;
    const list = text.match(LIST_ITEM);
    if (list) {
      const itemAt = list[1].replace(/\t/g, "    ").length;
      while (
        openItems.length > 0 &&
        openItems[openItems.length - 1] >= itemAt
      ) {
        openItems.pop();
      }
      openItems.push(itemAt);
      indent = openItems.length * (listIndent + itemIndent);
      text = text.slice(list[0].length);
    } else {
      // An unindented paragraph ends the list.
      if (!/^\s/.test(text)) openItems.length = 0;
      text = text.replace(HEADING, "").replace(QUOTE, "");
    }
    const perLine = Math.max(8, Math.floor((width - indent) / charWidth));
    lines += wrappedLines(visibleText(text).trim(), perLine);
  }
  return lines;
}

/** A short, stable fingerprint of a text (djb2). */
function hashText(text: string): string {
  let hash = 5381;
  for (let index = 0; index < text.length; index++) {
    hash = ((hash << 5) + hash + text.charCodeAt(index)) | 0;
  }
  return (hash >>> 0).toString(36);
}

/** Key of a section's rendered height: its text, width and text size. */
export function noteSectionMeasureKey(
  sourcePath: string,
  kind: NoteCardSection["kind"],
  textWidth: number,
  fontSize: number,
  markdown: string
): string {
  return [
    sourcePath,
    kind,
    textWidth,
    fontSize,
    markdown.length,
    hashText(markdown),
  ].join("|");
}

/** Rendered heights of note card sections, by `noteSectionMeasureKey`. */
export type NoteCardMeasures = ReadonlyMap<string, number>;

function planSection(
  kind: NoteCardSection["kind"],
  markdown: string,
  textWidth: number,
  maxLines: number,
  metrics: NoteCardMetrics,
  sourcePath: string,
  measures: NoteCardMeasures | undefined,
  entry: LogEntry | null = null
): NoteCardSection {
  const measureKey = noteSectionMeasureKey(
    sourcePath,
    kind,
    textWidth,
    metrics.fontSize,
    markdown
  );
  // Once the text has rendered, its real height replaces the estimate.
  const full =
    measures?.get(measureKey) ??
    (markdown ? estimateMarkdownLines(markdown, textWidth, metrics) : 0) *
      metrics.lineHeight;
  const cap = maxLines > 0 ? maxLines * metrics.lineHeight : Infinity;
  return {
    kind,
    date: entry?.date ?? null,
    title: entry?.title ?? "",
    markdown,
    bodyHeight: Math.ceil(Math.min(full, cap)),
    clipped: full > cap + 1,
    measureKey,
  };
}

/** A valid note card width: within range, on a whole step. */
export function clampNoteCardWidth(width: number): number {
  if (!Number.isFinite(width)) return NOTE_CARD_WIDTH_DEFAULT;
  const stepped =
    Math.round(width / NOTE_CARD_WIDTH_STEP) * NOTE_CARD_WIDTH_STEP;
  return Math.min(NOTE_CARD_WIDTH_MAX, Math.max(NOTE_CARD_WIDTH_MIN, stepped));
}

/** Lay out a note card: its sections and the exact size it renders at. */
export function planNoteCard(
  content: NoteCardContent,
  {
    width: requestedWidth = NOTE_CARD_WIDTH_DEFAULT,
    side,
    sourcePath,
    fontSize = NOTE_CARD_FONT_SIZE_DEFAULT,
    maxLines = NOTE_CARD_MAX_LINES_DEFAULT,
    badgeBelow = false,
    measures,
  }: NoteCardOptions
): NoteCardData {
  const metrics = getNoteCardMetrics(fontSize);
  const width = clampNoteCardWidth(requestedWidth);
  const textWidth = width - NOTE_CARD_FRAME_X;
  const sections: NoteCardSection[] = [];
  if (content.roadmap) {
    sections.push(
      planSection(
        "roadmap",
        content.roadmap,
        textWidth,
        maxLines,
        metrics,
        sourcePath,
        measures
      )
    );
  }
  if (content.entry) {
    sections.push(
      planSection(
        "entry",
        content.entry.body,
        textWidth,
        maxLines,
        metrics,
        sourcePath,
        measures,
        content.entry
      )
    );
  }
  const height =
    NOTE_CARD_FRAME_Y +
    sections.reduce(
      (sum, section) => sum + metrics.labelHeight + section.bodyHeight,
      0
    ) +
    Math.max(0, sections.length - 1) * NOTE_CARD_SECTION_GAP;
  const below = side === "below";
  return {
    sourcePath,
    side,
    width,
    height,
    gap: !below
      ? NOTE_CARD_GAP_BESIDE
      : badgeBelow
        ? NOTE_CARD_GAP_UNDER_BADGE
        : NOTE_CARD_GAP,
    after: below ? NOTE_CARD_AFTER : 0,
    fontSize: metrics.fontSize,
    lineHeight: metrics.lineHeight,
    sections,
  };
}

/**
 * Layout size of a card together with its note card. `card` keeps the task
 * card's own size, so edges and tree lanes can still aim at the card.
 */
export function withNoteCardSpace(
  dimensions: NodeDimensions,
  noteCard: NoteCardData | undefined
): NodeDimensions {
  if (!noteCard) return dimensions;
  const card = { width: dimensions.width, height: dimensions.height };
  if (noteCard.side === "right") {
    return {
      width: card.width + noteCard.gap + noteCard.width,
      height: Math.max(card.height, noteCard.height),
      card,
    };
  }
  return {
    width: Math.max(card.width, NOTE_CARD_INDENT + noteCard.width),
    height: card.height + noteCard.gap + noteCard.height + noteCard.after,
    card,
  };
}

export interface AttachNoteCardsOptions {
  /** Note sections by note path. */
  sectionsByPath: ReadonlyMap<string, NoteSections>;
  /**
   * Edges leave cards from the bottom (a top-down graph). Cards with
   * subtasks then get their note card beside them, clear of the edges;
   * cards without (including rows in a cluster) keep it below.
   */
  edgesFromBottom: boolean;
  /** Fold buttons sit on the bottom edge of cards (top-down layouts). */
  foldButtonsBelow: boolean;
  statuses: TaskStatusConfig[];
  fontSize?: number;
  maxLines?: number;
  /** Note card width, in px. */
  width?: number;
  /** Rendered section heights, used in place of the estimate. */
  measures?: NoteCardMeasures;
}

/** Give each open task note that has a roadmap or a log its note card. */
export function attachNoteCards<T extends Node>(
  nodes: T[],
  {
    sectionsByPath,
    edgesFromBottom,
    foldButtonsBelow,
    statuses,
    fontSize,
    maxLines,
    width,
    measures,
  }: AttachNoteCardsOptions
): T[] {
  if (sectionsByPath.size === 0) return nodes;
  return nodes.map((node) => {
    const data = node.data as TaskNodeData | undefined;
    const task = data?.task;
    if (!data || !task || !canShowNoteCard(task, statuses)) return node;
    const content = getNoteCardContent(sectionsByPath.get(task.link));
    if (!content) return node;
    const hasChildren = !!data.hasVisibleChildren;
    const noteCard = planNoteCard(content, {
      width,
      side: edgesFromBottom && hasChildren ? "right" : "below",
      sourcePath: task.link,
      fontSize,
      maxLines,
      badgeBelow: foldButtonsBelow && hasChildren,
      measures,
    });
    return { ...node, data: { ...data, noteCard } };
  });
}
