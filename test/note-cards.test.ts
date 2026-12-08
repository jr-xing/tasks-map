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
  estimateMarkdownLines,
  getNoteCardContent,
  getNoteCardWidth,
  NOTE_CARD_ENTRY_MAX_LINES,
  NOTE_CARD_FRAME_Y,
  NOTE_CARD_GAP,
  NOTE_CARD_INDENT,
  NOTE_CARD_LABEL_HEIGHT,
  NOTE_CARD_LINE_HEIGHT,
  NOTE_CARD_ROADMAP_MAX_LINES,
  NOTE_CARD_SECTION_GAP,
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

  describe("estimateMarkdownLines", () => {
    it("counts one line per short source line", () => {
      expect(estimateMarkdownLines("a\nb\nc", WIDE)).toBe(3);
    });

    it("wraps long lines to the column width", () => {
      const long = "word ".repeat(40).trim();
      expect(estimateMarkdownLines(long, 200)).toBeGreaterThan(4);
      expect(estimateMarkdownLines(long, WIDE)).toBe(1);
    });

    it("counts a blank line between paragraphs as a small gap", () => {
      expect(estimateMarkdownLines("a\n\nb", WIDE)).toBeCloseTo(2.3);
      expect(estimateMarkdownLines("\n\na\n\n", WIDE)).toBe(1);
    });

    it("measures wikilinks by the text they show", () => {
      const aliased = `See [[folder/a very long note name|it]] ${"x".repeat(20)}`;
      const plain = `See it ${"x".repeat(20)}`;
      expect(estimateMarkdownLines(aliased, 180)).toBe(
        estimateMarkdownLines(plain, 180)
      );
    });

    it("narrows nested list items and checkboxes", () => {
      const text = "x".repeat(28);
      expect(estimateMarkdownLines(text, 180)).toBe(1);
      expect(estimateMarkdownLines(`    - [ ] ${text}`, 180)).toBe(2);
    });

    it("keeps fenced lines unwrapped and skips the fences", () => {
      expect(estimateMarkdownLines("```\none\ntwo\n```", WIDE)).toBe(2);
    });
  });

  describe("planNoteCard", () => {
    const options = {
      cardWidth: 280,
      side: "below" as const,
      sourcePath: "a.md",
    };

    it("is a little narrower than its task card", () => {
      const card = planNoteCard({ roadmap: "plan", entry: null }, options);
      expect(card.width).toBe(getNoteCardWidth(280));
      expect(card.width).toBeLessThan(280);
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
          2 * NOTE_CARD_LABEL_HEIGHT +
          3 * NOTE_CARD_LINE_HEIGHT +
          NOTE_CARD_SECTION_GAP
      );
    });

    it("caps long sections and marks them clipped", () => {
      const many = Array.from({ length: 20 }, (_, index) => `line ${index}`);
      const card = planNoteCard(
        { roadmap: many.join("\n"), entry: makeEntry(many.join("\n")) },
        options
      );
      const [roadmap, entry] = card.sections;
      expect(roadmap.bodyHeight).toBe(
        NOTE_CARD_ROADMAP_MAX_LINES * NOTE_CARD_LINE_HEIGHT
      );
      expect(entry.bodyHeight).toBe(
        NOTE_CARD_ENTRY_MAX_LINES * NOTE_CARD_LINE_HEIGHT
      );
      expect(roadmap.clipped && entry.clipped).toBe(true);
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
      expect(card.height).toBe(NOTE_CARD_FRAME_Y + NOTE_CARD_LABEL_HEIGHT);
    });
  });

  describe("withNoteCardSpace", () => {
    const card = { width: 280, height: 32 };
    const note = planNoteCard(
      { roadmap: "plan", entry: null },
      { cardWidth: 280, side: "below", sourcePath: "a.md" }
    );

    it("leaves a node without a note card as it is", () => {
      expect(withNoteCardSpace(card, undefined)).toBe(card);
    });

    it("keeps room under the card, and remembers the card's own size", () => {
      expect(withNoteCardSpace(card, note)).toEqual({
        width: Math.max(280, NOTE_CARD_INDENT + note.width),
        height: 32 + NOTE_CARD_GAP + note.height,
        card,
      });
    });

    it("keeps room beside the card when the note card goes right", () => {
      const right = { ...note, side: "right" as const };
      expect(withNoteCardSpace(card, right)).toEqual({
        width: 280 + NOTE_CARD_GAP + note.width,
        height: Math.max(32, note.height),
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
      statuses: DEFAULT_TASK_STATUSES,
      cardWidth: () => 250,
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
        width: getNoteCardWidth(250),
        side: "below",
      });
      expect(result[1]).toBe(nodes[1]);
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
      { cardWidth: 280, side: "below", sourcePath: "row.md" }
    );

    it("minimal cards keep their own size; the layout adds the note card", () => {
      const card = getMinimalCardDimensions({ task });
      const node = getMinimalNodeDimensions({ task, noteCard });
      expect(card.height).toBe(32);
      expect(node.height).toBe(32 + NOTE_CARD_GAP + noteCard.height);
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
