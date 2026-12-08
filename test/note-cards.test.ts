import { Node } from "reactflow";
import { LogEntry, NoteSections } from "../src/lib/catch-up";
import {
  getMinimalCardDimensions,
  getMinimalNodeDimensions,
} from "../src/lib/layout/dimensions";
import { layoutTree } from "../src/lib/layout/tree";
import {
  attachNoteCards,
  canShowNoteCard,
  clampNoteCardFontSize,
  estimateMarkdownLines,
  getNoteCardContent,
  getNoteCardMetrics,
  NOTE_CARD_AFTER,
  NOTE_CARD_FRAME_Y,
  NOTE_CARD_GAP,
  NOTE_CARD_GAP_BESIDE,
  NOTE_CARD_GAP_UNDER_BADGE,
  NOTE_CARD_INDENT,
  NOTE_CARD_SECTION_GAP,
  NOTE_CARD_WIDTH_DEFAULT,
  NOTE_CARD_WIDTH_MAX,
  noteSectionMeasureKey,
  planNoteCard,
  withNoteCardSpace,
} from "../src/lib/note-cards";
import { DEFAULT_TASK_STATUSES } from "../src/lib/status-config";
import { DataviewTask } from "../src/types/dataview-task";
import { NoteTask } from "../src/types/note-task";
import { TaskNodeData } from "../src/types/task";

function makeTask(
  id: string,
  overrides: Partial<ConstructorParameters<typeof NoteTask>[0]> = {}
): NoteTask {
  return new NoteTask({
    id,
    summary: id,
    text: id,
    tags: [],
    status: "todo",
    priority: "normal",
    link: `${id}.md`,
    incomingLinks: [],
    starred: false,
    ...overrides,
  });
}

function makeEntry(body: string, date: string | null = "2026-12-04"): LogEntry {
  return { date, title: "Reordered analysis", body, line: 12 };
}

function makeNode(task: NoteTask | DataviewTask): Node<TaskNodeData> {
  return {
    id: task.id,
    type: "task",
    position: { x: 0, y: 0 },
    data: { task },
  };
}

const WIDE = 2000;
const M11 = getNoteCardMetrics(11);
const LINES = Array.from({ length: 30 }, (_, index) => `line ${index}`).join(
  "\n"
);

describe("note cards", () => {
  describe("getNoteCardContent", () => {
    it("takes the roadmap and the newest entry", () => {
      const newest = makeEntry("newest");
      const sections: NoteSections = {
        roadmap: "1. Step",
        log: [newest, makeEntry("older", "2026-11-01")],
      };
      expect(getNoteCardContent(sections)).toEqual({
        roadmap: "1. Step",
        entry: newest,
      });
    });

    it("keeps a note with only a log or only a roadmap", () => {
      expect(
        getNoteCardContent({ roadmap: null, log: [makeEntry("x")] })?.roadmap
      ).toBeNull();
      expect(
        getNoteCardContent({ roadmap: "plan", log: [] })?.entry
      ).toBeNull();
    });

    it("is null for a note with neither, or one not read yet", () => {
      expect(getNoteCardContent({ roadmap: null, log: [] })).toBeNull();
      expect(getNoteCardContent(undefined)).toBeNull();
    });
  });

  describe("canShowNoteCard", () => {
    it.each([
      ["todo", true],
      ["in_progress", true],
      ["done", false],
      ["canceled", false],
    ])("note with status %s → %s", (status, expected) => {
      const task = makeTask("a", { status });
      expect(canShowNoteCard(task, DEFAULT_TASK_STATUSES)).toBe(expected);
    });

    it("skips inline tasks, which have no note of their own", () => {
      const task = new DataviewTask({
        id: "abc",
        summary: "inline",
        text: "inline",
        tags: [],
        status: "todo",
        priority: "",
        link: "daily.md",
        incomingLinks: [],
        starred: false,
      });
      expect(canShowNoteCard(task, DEFAULT_TASK_STATUSES)).toBe(false);
    });
  });

  describe("font size", () => {
    it.each([
      [3, 8],
      [11.3, 11.5],
      [40, 14],
      [Number.NaN, 11],
    ])("clamps %s to %s", (input, expected) => {
      expect(clampNoteCardFontSize(input)).toBe(expected);
    });

    it("keeps the 15px line measured at 11px and scales from it", () => {
      expect(M11).toMatchObject({ lineHeight: 15, labelHeight: 17 });
      expect(getNoteCardMetrics(8).lineHeight).toBe(11);
      expect(getNoteCardMetrics(14).lineHeight).toBe(19);
    });
  });

  describe("estimateMarkdownLines", () => {
    it("counts one line per short source line", () => {
      expect(estimateMarkdownLines("a\nb\nc", WIDE)).toBe(3);
    });

    it("wraps long lines to the column width", () => {
      const long = "word ".repeat(40).trim();
      expect(estimateMarkdownLines(long, 200)).toBeGreaterThan(4);
      expect(estimateMarkdownLines(long, WIDE)).toBe(1);
    });

    it("fits more per line in smaller text", () => {
      const long = "word ".repeat(40).trim();
      expect(
        estimateMarkdownLines(long, 200, getNoteCardMetrics(8))
      ).toBeLessThan(estimateMarkdownLines(long, 200, M11));
    });

    it("counts a blank line between paragraphs as a small gap", () => {
      expect(estimateMarkdownLines("a\n\nb", WIDE)).toBeCloseTo(2.3);
      expect(estimateMarkdownLines("\n\na\n\n", WIDE)).toBe(1);
    });

    it("measures wikilinks by the text they show, plus a status icon", () => {
      // 180px holds 31 characters (5.65px each).
      const aliased = (fill: number) =>
        `See [[folder/a very long note name|it]] ${"x".repeat(fill)}`;
      // "See" + icon (3) + "it" + space: 10 characters before the fill.
      expect(estimateMarkdownLines(aliased(21), 180)).toBe(1);
      expect(estimateMarkdownLines(aliased(22), 180)).toBe(2);
    });

    it("counts bold text as wider", () => {
      const words = "abcdefg ".repeat(4).trim(); // 31 characters
      expect(estimateMarkdownLines(words, 180)).toBe(1);
      expect(estimateMarkdownLines(`**${words}**`, 180)).toBe(2);
    });

    it("narrows nested list items and checkboxes", () => {
      const text = "x".repeat(28);
      expect(estimateMarkdownLines(text, 180)).toBe(1);
      expect(estimateMarkdownLines(`- a\n    - [ ] ${text}`, 180)).toBe(1 + 2);
    });

    it("nests by the items above, however far they are indented", () => {
      // Two levels leave 105px: 18 characters a line.
      const text = "x".repeat(18);
      for (const nested of ["  ", "    ", "\t"]) {
        expect(estimateMarkdownLines(`- a\n${nested}- ${text}`, 180)).toBe(2);
        expect(estimateMarkdownLines(`- a\n${nested}- ${text}x`, 180)).toBe(3);
      }
      // Same-level items and items after a paragraph are not nested.
      expect(estimateMarkdownLines(`- a\n- ${text}x`, 180)).toBe(2);
      expect(estimateMarkdownLines(`- a\nend\n    - ${text}x`, 180)).toBe(3);
    });

    it("indents numbered and bullet items like checkbox items", () => {
      // 180px less one level (16px padding, 21.4px item margin): 25 chars.
      const text = "x".repeat(26);
      expect(estimateMarkdownLines(text, 180)).toBe(1);
      expect(estimateMarkdownLines(`1. ${text}`, 180)).toBe(2);
      expect(estimateMarkdownLines(`- ${text}`, 180)).toBe(2);
      expect(estimateMarkdownLines(`- [ ] ${text}`, 180)).toBe(2);
    });

    it("keeps fenced lines unwrapped and skips the fences", () => {
      expect(estimateMarkdownLines("```\none\ntwo\n```", WIDE)).toBe(2);
    });
  });

  describe("planNoteCard", () => {
    const options = {
      width: 240,
      side: "below" as const,
      sourcePath: "a.md",
    };
    const long = { roadmap: LINES, entry: makeEntry(LINES) };

    it("takes the width it is given, within range", () => {
      const plan = { roadmap: "plan", entry: null };
      expect(planNoteCard(plan, options).width).toBe(240);
      expect(planNoteCard(plan, { ...options, width: 400 }).width).toBe(400);
      expect(planNoteCard(plan, { ...options, width: 9999 }).width).toBe(
        NOTE_CARD_WIDTH_MAX
      );
      expect(planNoteCard(plan, { ...options, width: undefined }).width).toBe(
        NOTE_CARD_WIDTH_DEFAULT
      );
    });

    it("needs fewer lines when wider", () => {
      const content = { roadmap: "word ".repeat(200), entry: null };
      const narrow = planNoteCard(content, { ...options, maxLines: 0 });
      const wide = planNoteCard(content, {
        ...options,
        width: 480,
        maxLines: 0,
      });
      expect(wide.height).toBeLessThan(narrow.height);
    });

    it("adds the frame, labels, bodies and the gap between sections", () => {
      const card = planNoteCard(
        { roadmap: "one\ntwo", entry: makeEntry("three") },
        options
      );
      expect(card.sections.map((section) => section.kind)).toEqual([
        "roadmap",
        "entry",
      ]);
      expect(card.height).toBe(
        NOTE_CARD_FRAME_Y +
          2 * M11.labelHeight +
          3 * M11.lineHeight +
          NOTE_CARD_SECTION_GAP
      );
    });

    it.each([6, 10, 20])(
      "caps each section at %i lines and marks it clipped",
      (maxLines) => {
        const card = planNoteCard(long, { ...options, maxLines });
        for (const section of card.sections) {
          expect(section.bodyHeight).toBe(maxLines * M11.lineHeight);
          expect(section.clipped).toBe(true);
        }
      }
    );

    it("shows everything when the length is 0 (all)", () => {
      const card = planNoteCard(long, { ...options, maxLines: 0 });
      for (const section of card.sections) {
        expect(section.bodyHeight).toBe(30 * M11.lineHeight);
        expect(section.clipped).toBe(false);
      }
    });

    it("smaller text takes less height", () => {
      const text = { roadmap: "word ".repeat(60).trim(), entry: null };
      const normal = planNoteCard(text, { ...options, maxLines: 0 });
      const small = planNoteCard(text, {
        ...options,
        maxLines: 0,
        fontSize: 8,
      });
      expect(small.height).toBeLessThan(normal.height);
      expect(small).toMatchObject({
        fontSize: 8,
        lineHeight: getNoteCardMetrics(8).lineHeight,
      });
    });

    it("sits close to its card, farther under a fold button, with room after", () => {
      const plan = { roadmap: "plan", entry: null };
      const plain = planNoteCard(plan, options);
      expect(plain).toMatchObject({
        gap: NOTE_CARD_GAP,
        after: NOTE_CARD_AFTER,
      });
      expect(NOTE_CARD_AFTER).toBeGreaterThan(NOTE_CARD_GAP);
      expect(planNoteCard(plan, { ...options, badgeBelow: true }).gap).toBe(
        NOTE_CARD_GAP_UNDER_BADGE
      );
      expect(planNoteCard(plan, { ...options, side: "right" })).toMatchObject({
        gap: NOTE_CARD_GAP_BESIDE,
        after: 0,
      });
    });

    it("shows only the heading of an entry with no text", () => {
      const card = planNoteCard(
        { roadmap: null, entry: makeEntry("") },
        options
      );
      expect(card.sections[0]).toMatchObject({
        kind: "entry",
        date: "2026-12-04",
        title: "Reordered analysis",
        bodyHeight: 0,
        clipped: false,
      });
      expect(card.height).toBe(NOTE_CARD_FRAME_Y + M11.labelHeight);
    });
  });

  describe("measured heights", () => {
    const content = { roadmap: "plan\nmore", entry: null };
    const base = { width: 240, side: "below" as const, sourcePath: "a.md" };
    const key = planNoteCard(content, base).sections[0].measureKey;

    it("keeps exactly the rendered height once the text has rendered", () => {
      const measured = planNoteCard(content, {
        ...base,
        measures: new Map([[key, 37]]),
      });
      expect(measured.sections[0].bodyHeight).toBe(37);
      expect(measured.sections[0].clipped).toBe(false);
    });

    it("still caps the rendered height at the line limit", () => {
      const tall = planNoteCard(content, {
        ...base,
        maxLines: 6,
        measures: new Map([[key, 500]]),
      });
      expect(tall.sections[0].bodyHeight).toBe(6 * M11.lineHeight);
      expect(tall.sections[0].clipped).toBe(true);
    });

    it("keys the height by text, width and text size", () => {
      const keyOf = (width: number, fontSize: number, markdown: string) =>
        noteSectionMeasureKey("a.md", "roadmap", width, fontSize, markdown);
      expect(keyOf(220, 11, "a")).toBe(keyOf(220, 11, "a"));
      expect(
        new Set([
          keyOf(220, 11, "a"),
          keyOf(240, 11, "a"),
          keyOf(220, 12, "a"),
          keyOf(220, 11, "b"),
        ]).size
      ).toBe(4);
      expect(key).toBe(keyOf(220, 11, "plan\nmore"));
    });

    it("passes measures through attachNoteCards", () => {
      const node = {
        id: "open",
        position: { x: 0, y: 0 },
        data: { task: makeTask("open") } as TaskNodeData,
      };
      const sections = new Map<string, NoteSections>([
        ["open.md", { roadmap: "plan", log: [] }],
      ]);
      const plain = attachNoteCards([node], {
        sectionsByPath: sections,
        edgesFromBottom: false,
        foldButtonsBelow: false,
        statuses: DEFAULT_TASK_STATUSES,
      });
      const roadmapKey = plain[0].data.noteCard!.sections[0].measureKey;
      const measured = attachNoteCards([node], {
        sectionsByPath: sections,
        edgesFromBottom: false,
        foldButtonsBelow: false,
        statuses: DEFAULT_TASK_STATUSES,
        measures: new Map([[roadmapKey, 90]]),
      });
      expect(measured[0].data.noteCard!.sections[0].bodyHeight).toBe(90);
    });
  });

  describe("withNoteCardSpace", () => {
    const card = { width: 280, height: 32 };
    const plan = { roadmap: "plan", entry: null };
    const note = planNoteCard(plan, {
      width: 240,
      side: "below",
      sourcePath: "a.md",
    });

    it("leaves a node without a note card as it is", () => {
      expect(withNoteCardSpace(card, undefined)).toBe(card);
    });

    it("keeps room under the card, and remembers the card's own size", () => {
      expect(withNoteCardSpace(card, note)).toEqual({
        width: Math.max(280, NOTE_CARD_INDENT + note.width),
        height: 32 + NOTE_CARD_GAP + note.height + NOTE_CARD_AFTER,
        card,
      });
    });

    it("keeps room beside the card when the note card goes right", () => {
      const right = planNoteCard(plan, {
        width: 240,
        side: "right",
        sourcePath: "a.md",
      });
      expect(withNoteCardSpace(card, right)).toEqual({
        width: 280 + NOTE_CARD_GAP_BESIDE + right.width,
        height: Math.max(32, right.height),
        card,
      });
    });
  });

  describe("attachNoteCards", () => {
    const sectionsByPath = new Map<string, NoteSections>([
      ["open.md", { roadmap: "plan", log: [] }],
      ["done.md", { roadmap: "plan", log: [] }],
      ["empty.md", { roadmap: null, log: [] }],
    ]);
    const options = {
      sectionsByPath,
      edgesFromBottom: false,
      foldButtonsBelow: false,
      statuses: DEFAULT_TASK_STATUSES,
      width: 200,
    };

    it("gives open notes with a roadmap or log their note card", () => {
      const nodes = [
        makeNode(makeTask("open")),
        makeNode(makeTask("done", { status: "done" })),
        makeNode(makeTask("empty")),
        makeNode(makeTask("unread")),
      ];
      const result = attachNoteCards(nodes, options);
      expect(result.map((node) => !!node.data.noteCard)).toEqual([
        true,
        false,
        false,
        false,
      ]);
      expect(result[0].data.noteCard).toMatchObject({
        sourcePath: "open.md",
        width: 200,
        side: "below",
      });
      expect(result[1]).toBe(nodes[1]);
    });

    it("passes the length and text size on", () => {
      const [node] = attachNoteCards([makeNode(makeTask("open"))], {
        ...options,
        fontSize: 9,
        maxLines: 20,
      });
      expect(node.data.noteCard?.fontSize).toBe(9);
    });

    it("puts the note card beside cards with subtasks when edges leave from the bottom", () => {
      const parent = makeNode(makeTask("open"));
      parent.data.hasVisibleChildren = true;
      const leaf = makeNode(makeTask("open"));
      const [beside, below] = attachNoteCards([parent, leaf], {
        ...options,
        edgesFromBottom: true,
      });
      expect(beside.data.noteCard?.side).toBe("right");
      expect(below.data.noteCard?.side).toBe("below");
      const [flat] = attachNoteCards([parent], options);
      expect(flat.data.noteCard?.side).toBe("below");
    });

    it("clears the fold button under cards with subtasks", () => {
      const parent = makeNode(makeTask("open"));
      parent.data.hasVisibleChildren = true;
      const leaf = makeNode(makeTask("open"));
      const [withBadge, withoutBadge] = attachNoteCards([parent, leaf], {
        ...options,
        foldButtonsBelow: true,
      });
      expect(withBadge.data.noteCard?.gap).toBe(NOTE_CARD_GAP_UNDER_BADGE);
      expect(withoutBadge.data.noteCard?.gap).toBe(NOTE_CARD_GAP);
    });

    it("returns the nodes untouched when no note was read", () => {
      const nodes = [makeNode(makeTask("open"))];
      expect(
        attachNoteCards(nodes, { ...options, sectionsByPath: new Map() })
      ).toBe(nodes);
    });
  });

  describe("layout room", () => {
    const task = makeTask("row");
    const noteCard = planNoteCard(
      { roadmap: "plan", entry: makeEntry("did things") },
      { width: 240, side: "below", sourcePath: "row.md" }
    );

    it("minimal cards keep their own size; the layout adds the note card", () => {
      const card = getMinimalCardDimensions({ task });
      const node = getMinimalNodeDimensions({ task, noteCard });
      expect(card.height).toBe(32);
      expect(node.height).toBe(
        32 + NOTE_CARD_GAP + noteCard.height + NOTE_CARD_AFTER
      );
      expect(node.card).toEqual(card);
    });

    it("tree dots stay on the task card, not the middle of the row", () => {
      const tall = withNoteCardSpace({ width: 280, height: 32 }, noteCard);
      const layout = layoutTree({
        nodeIds: ["row"],
        edges: [],
        dimensions: new Map([["row", tall]]),
        direction: "Vertical",
      });
      expect(layout.rows[0].anchor).toBe(16);
      expect(layout.rows[0].size).toBe(tall.height);
    });
  });
});
