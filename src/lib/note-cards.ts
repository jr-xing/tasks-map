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

/** Space between the task card and its note card. */
export const NOTE_CARD_GAP = 14;
/** How far a note card under its task sits in from the task's left edge. */
export const NOTE_CARD_INDENT = 14;
/** A note card is this much of its task card's width. */
export const NOTE_CARD_WIDTH_RATIO = 0.85;
export const NOTE_CARD_LINE_HEIGHT = 15;
/** Padding and border, top and bottom together. */
export const NOTE_CARD_FRAME_Y = 16;
/** Padding and border, left and right together. */
export const NOTE_CARD_FRAME_X = 20;
/** Height of a section's label line ("Roadmap", the entry's date). */
export const NOTE_CARD_LABEL_HEIGHT = 17;
/** Gap (with its divider) between the roadmap and the log entry. */
export const NOTE_CARD_SECTION_GAP = 8;
export const NOTE_CARD_ROADMAP_MAX_LINES = 6;
export const NOTE_CARD_ENTRY_MAX_LINES = 8;
/** Average character width at the note card's text size. */
const CHAR_WIDTH = 5.9;
/** Indent of one list level, plus a checkbox where there is one. */
const LIST_INDENT = 16;
const CHECKBOX_WIDTH = 16;
/** A blank line between paragraphs renders as a small gap, not a line. */
const BLANK_LINE = 0.3;

export type NoteCardSide = "below" | "right";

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
  /** The estimate says the text is longer than the space kept for it. */
  clipped: boolean;
}

export interface NoteCardData {
  /** Note path, for rendering links and opening the note. */
  sourcePath: string;
  side: NoteCardSide;
  width: number;
  height: number;
  sections: NoteCardSection[];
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

/** Markdown reduced to roughly the text it renders, for measuring. */
function visibleText(line: string): string {
  return line
    .replace(/!?\[\[[^\]|]*\|([^\]]*)\]\]/g, "$1")
    .replace(/!?\[\[([^\]]*)\]\]/g, (_match, target: string) => {
      const name = target.split("#")[0].split("/").pop() ?? target;
      return name || target;
    })
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/(\*\*|__|==|~~|`)/g, "");
}

const LIST_ITEM = /^(\s*)([-*+]|\d+[.)])\s+(\[.\]\s+)?/;
const HEADING = /^#{1,6}\s+/;
const QUOTE = /^>\s?/;
const FENCE = /^\s*(```|~~~)/;

/** Rendered lines a markdown block takes in a column `width` px wide. */
export function estimateMarkdownLines(markdown: string, width: number): number {
  let lines = 0;
  let pendingBlank = false;
  let fenced = false;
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
      const level = Math.floor(list[1].replace(/\t/g, "  ").length / 2);
      indent = (level + 1) * LIST_INDENT + (list[3] ? CHECKBOX_WIDTH : 0);
      text = text.slice(list[0].length);
    } else {
      text = text.replace(HEADING, "").replace(QUOTE, "");
    }
    const perLine = Math.max(8, Math.floor((width - indent) / CHAR_WIDTH));
    lines += Math.max(1, Math.ceil(visibleText(text).trim().length / perLine));
  }
  return lines;
}

function planSection(
  kind: NoteCardSection["kind"],
  markdown: string,
  textWidth: number,
  maxLines: number,
  entry: LogEntry | null = null
): NoteCardSection {
  const lines = markdown ? estimateMarkdownLines(markdown, textWidth) : 0;
  return {
    kind,
    date: entry?.date ?? null,
    title: entry?.title ?? "",
    markdown,
    bodyHeight: Math.ceil(Math.min(lines, maxLines) * NOTE_CARD_LINE_HEIGHT),
    clipped: lines > maxLines,
  };
}

/** Width of the note card that goes with a task card `cardWidth` wide. */
export function getNoteCardWidth(cardWidth: number): number {
  return Math.round(cardWidth * NOTE_CARD_WIDTH_RATIO);
}

/** Lay out a note card: its sections and the exact size it renders at. */
export function planNoteCard(
  content: NoteCardContent,
  options: { cardWidth: number; side: NoteCardSide; sourcePath: string }
): NoteCardData {
  const width = getNoteCardWidth(options.cardWidth);
  const textWidth = width - NOTE_CARD_FRAME_X;
  const sections: NoteCardSection[] = [];
  if (content.roadmap) {
    sections.push(
      planSection(
        "roadmap",
        content.roadmap,
        textWidth,
        NOTE_CARD_ROADMAP_MAX_LINES
      )
    );
  }
  if (content.entry) {
    sections.push(
      planSection(
        "entry",
        content.entry.body,
        textWidth,
        NOTE_CARD_ENTRY_MAX_LINES,
        content.entry
      )
    );
  }
  const height =
    NOTE_CARD_FRAME_Y +
    sections.reduce(
      (sum, section) => sum + NOTE_CARD_LABEL_HEIGHT + section.bodyHeight,
      0
    ) +
    Math.max(0, sections.length - 1) * NOTE_CARD_SECTION_GAP;
  return {
    sourcePath: options.sourcePath,
    side: options.side,
    width,
    height,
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
      width: card.width + NOTE_CARD_GAP + noteCard.width,
      height: Math.max(card.height, noteCard.height),
      card,
    };
  }
  return {
    width: Math.max(card.width, NOTE_CARD_INDENT + noteCard.width),
    height: card.height + NOTE_CARD_GAP + noteCard.height,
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
  statuses: TaskStatusConfig[];
  /** Width of a node's task card on its own. */
  cardWidth: (_data: TaskNodeData) => number;
}

/** Give each open task note that has a roadmap or a log its note card. */
export function attachNoteCards<T extends Node>(
  nodes: T[],
  {
    sectionsByPath,
    edgesFromBottom,
    statuses,
    cardWidth,
  }: AttachNoteCardsOptions
): T[] {
  if (sectionsByPath.size === 0) return nodes;
  return nodes.map((node) => {
    const data = node.data as TaskNodeData | undefined;
    const task = data?.task;
    if (!data || !task || !canShowNoteCard(task, statuses)) return node;
    const content = getNoteCardContent(sectionsByPath.get(task.link));
    if (!content) return node;
    const noteCard = planNoteCard(content, {
      cardWidth: cardWidth(data),
      side: edgesFromBottom && data.hasVisibleChildren ? "right" : "below",
      sourcePath: task.link,
    });
    return { ...node, data: { ...data, noteCard } };
  });
}
