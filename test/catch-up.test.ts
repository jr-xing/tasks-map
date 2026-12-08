import {
  anchoredElementTop,
  buildCatchUpChain,
  clampZoom,
  describeEntryAge,
  LogEntry,
  openEarlierPane,
  parseEntryHeading,
  parseNoteSections,
  renderCatchUpText,
  sortByLatestEntry,
  sortLogEntries,
  zoomFromWheel,
} from "../src/lib/catch-up";
import { DEFAULT_TASK_STATUSES } from "../src/lib/status-config";
import { NoteTask } from "../src/types/note-task";

function makeTask(id: string, parents: string[] = []): NoteTask {
  return new NoteTask({
    id,
    summary: id,
    text: id,
    tags: [],
    status: "todo",
    priority: "normal",
    link: `${id}.md`,
    incomingLinks: parents,
    starred: false,
  });
}

function makeEntry(date: string | null, title: string): LogEntry {
  return { date, title, body: "", line: 1 };
}

const SKILL_NOTE = `---
status: open
projects:
  - "[[Parent]]"
---

## Roadmap

1. Measured T1/T2 → CHIP
2. T2 → global T1

## Log

### [[2026-12-04]] — Reordered analysis
Why we reordered.

#### Original plan
Step one first.

### [[2026-11-28]] — Created
Created from the plan.

## Notes
Not part of the log.
`;

const LEGACY_NOTE = `## Log

### 2026-11-17 — Created
First.

### 2026-11-22 — View review files ready
Second.
`;

describe("parseEntryHeading", () => {
  it.each([
    ["[[2026-12-04]] — Reordered analysis", "2026-12-04", "Reordered analysis"],
    ["2026-11-17 — Created", "2026-11-17", "Created"],
    ["[[2026-12-04|Dec 4]] - Moved", "2026-12-04", "Moved"],
    ["[[2026-12-08]]", "2026-12-08", ""],
    ["2026-11-17: Status", "2026-11-17", "Status"],
    ["Semantically anchored", null, "Semantically anchored"],
  ])("parses %s", (heading, date, title) => {
    expect(parseEntryHeading(heading)).toEqual({ date, title });
  });
});

describe("parseNoteSections", () => {
  it("reads the roadmap and the log entries verbatim", () => {
    const sections = parseNoteSections(SKILL_NOTE);
    expect(sections.roadmap).toBe(
      "1. Measured T1/T2 → CHIP\n2. T2 → global T1"
    );
    expect(sections.log.map((entry) => entry.title)).toEqual([
      "Reordered analysis",
      "Created",
    ]);
    expect(sections.log[0].body).toBe(
      "Why we reordered.\n\n#### Original plan\nStep one first."
    );
  });

  it("stops the log at the next section", () => {
    const sections = parseNoteSections(SKILL_NOTE);
    expect(sections.log[1].body).toBe("Created from the plan.");
  });

  it("counts heading lines from the top of the file", () => {
    const sections = parseNoteSections(SKILL_NOTE);
    const lines = SKILL_NOTE.split("\n");
    expect(lines[sections.log[0].line - 1]).toBe(
      "### [[2026-12-04]] — Reordered analysis"
    );
  });

  it("puts the newest entry first in notes written oldest first", () => {
    const sections = parseNoteSections(LEGACY_NOTE);
    expect(sections.log.map((entry) => entry.date)).toEqual([
      "2026-11-22",
      "2026-11-17",
    ]);
  });

  it("returns nothing for a note without the sections", () => {
    expect(parseNoteSections("# Title\n\nJust text.\n")).toEqual({
      roadmap: null,
      log: [],
    });
  });

  it("accepts a `## Logs` heading", () => {
    const sections = parseNoteSections("## Logs\n\n### 2026-01-02 — A\n");
    expect(sections.log).toHaveLength(1);
  });

  describe("edge cases", () => {
    it("ignores headings inside code blocks", () => {
      const note = [
        "## Log",
        "### 2026-01-02 — Real",
        "```",
        "### 2026-01-03 — In code",
        "## Not a section",
        "```",
        "after code",
      ].join("\n");
      const sections = parseNoteSections(note);
      expect(sections.log).toHaveLength(1);
      expect(sections.log[0].body).toContain("after code");
    });

    it("treats an empty roadmap as missing", () => {
      expect(parseNoteSections("## Roadmap\n\n## Log\n").roadmap).toBeNull();
    });

    it("skips text between the log heading and its first entry", () => {
      const sections = parseNoteSections(
        "## Log\nPhase 2 starts here.\n### 2026-01-02 — A\nbody"
      );
      expect(sections.log).toEqual([
        { date: "2026-01-02", title: "A", body: "body", line: 3 },
      ]);
    });

    it("handles Windows line endings", () => {
      const sections = parseNoteSections(SKILL_NOTE.replace(/\n/g, "\r\n"));
      expect(sections.log).toHaveLength(2);
      expect(sections.roadmap).not.toContain("\r");
    });
  });
});

describe("sortLogEntries", () => {
  it("keeps same-day order in a newest-first note", () => {
    const sorted = sortLogEntries([
      makeEntry("2026-12-04", "later"),
      makeEntry("2026-12-04", "earlier"),
      makeEntry("2026-12-01", "old"),
    ]);
    expect(sorted.map((entry) => entry.title)).toEqual([
      "later",
      "earlier",
      "old",
    ]);
  });

  it("reverses same-day order in an oldest-first note", () => {
    const sorted = sortLogEntries([
      makeEntry("2026-11-01", "old"),
      makeEntry("2026-11-17", "earlier"),
      makeEntry("2026-11-17", "later"),
    ]);
    expect(sorted.map((entry) => entry.title)).toEqual([
      "later",
      "earlier",
      "old",
    ]);
  });

  it("puts undated entries last", () => {
    const sorted = sortLogEntries([
      makeEntry(null, "undated"),
      makeEntry("2026-11-17", "dated"),
    ]);
    expect(sorted.map((entry) => entry.title)).toEqual(["dated", "undated"]);
  });
});

describe("buildCatchUpChain", () => {
  const project = makeTask("project");
  const parent = makeTask("parent", ["project"]);
  const focused = makeTask("focused", ["parent", "other"]);
  const other = makeTask("other");
  const childA = makeTask("childA", ["focused"]);
  const tasks = [project, parent, focused, other, childA];

  it("stacks the project, the parents and the task", () => {
    const chain = buildCatchUpChain("focused", tasks, DEFAULT_TASK_STATUSES);
    expect(chain?.path.map((task) => task.id)).toEqual([
      "project",
      "parent",
      "focused",
    ]);
    expect(chain?.otherParents.map((task) => task.id)).toEqual(["other"]);
    expect(chain?.children.map((task) => task.id)).toEqual(["childA"]);
  });

  it("follows another parent when asked", () => {
    const chain = buildCatchUpChain(
      "focused",
      tasks,
      DEFAULT_TASK_STATUSES,
      "other"
    );
    expect(chain?.path.map((task) => task.id)).toEqual(["other", "focused"]);
    expect(chain?.otherParents.map((task) => task.id)).toEqual(["parent"]);
  });

  it("ignores a parent choice that is not a parent", () => {
    const chain = buildCatchUpChain(
      "focused",
      tasks,
      DEFAULT_TASK_STATUSES,
      "childA"
    );
    expect(chain?.path.map((task) => task.id)).toEqual([
      "project",
      "parent",
      "focused",
    ]);
  });

  it("works for a lone task", () => {
    const chain = buildCatchUpChain("other", tasks, DEFAULT_TASK_STATUSES);
    expect(chain?.path.map((task) => task.id)).toEqual(["other"]);
  });

  it("returns null for an unknown task", () => {
    expect(buildCatchUpChain("nope", tasks, DEFAULT_TASK_STATUSES)).toBeNull();
  });
});

describe("sortByLatestEntry", () => {
  it("puts recently updated subtasks first", () => {
    const dates: Record<string, string | null> = {
      a: "2026-11-01",
      b: null,
      c: "2026-12-01",
    };
    const sorted = sortByLatestEntry(
      [makeTask("a"), makeTask("b"), makeTask("c")],
      (task) => dates[task.id]
    );
    expect(sorted.map((task) => task.id)).toEqual(["c", "a", "b"]);
  });
});

describe("describeEntryAge", () => {
  it.each([
    ["2026-12-08", { unit: "today", count: 0 }],
    ["2026-12-07", { unit: "yesterday", count: 1 }],
    ["2026-12-04", { unit: "days", count: 4 }],
    ["2026-11-17", { unit: "weeks", count: 3 }],
    ["2026-09-09", { unit: "months", count: 3 }],
  ])("describes %s", (date, age) => {
    expect(describeEntryAge(date, "2026-12-08")).toEqual(age);
  });

  it("returns null for a future date", () => {
    expect(describeEntryAge("2026-12-09", "2026-12-08")).toBeNull();
  });
});

describe("openEarlierPane", () => {
  it("opens the entry before the oldest one shown, on the right", () => {
    expect(openEarlierPane([0], 3)).toEqual([0, 1]);
    expect(openEarlierPane([0, 1], 3)).toEqual([0, 1, 2]);
  });

  it("returns null when the oldest entry is already open", () => {
    expect(openEarlierPane([0, 1, 2], 3)).toBeNull();
    expect(openEarlierPane([0], 1)).toBeNull();
  });
});

describe("zoom", () => {
  it.each([
    [0.1, 0.3],
    [5, 2],
    [0.876, 0.88],
    [Number.NaN, 1],
  ])("clamps %s to %s", (zoom, expected) => {
    expect(clampZoom(zoom)).toBe(expected);
  });

  it("zooms out on wheel down and in on wheel up", () => {
    expect(zoomFromWheel(1, 100)).toBeCloseTo(0.82, 2);
    expect(zoomFromWheel(1, -100)).toBeCloseTo(1.22, 2);
    expect(zoomFromWheel(0.3, 100)).toBe(0.3);
  });

  it("keeps the point under the pointer in place", () => {
    // Pointer 100px below the element's top; zooming out by half leaves
    // 50px between them, so the element's top moves down to 150.
    expect(anchoredElementTop(200, 100, 1, 0.5)).toBe(150);
    expect(anchoredElementTop(200, 100, 1, 2)).toBe(0);
  });
});

describe("renderCatchUpText", () => {
  it("prints each note's roadmap and latest entry", () => {
    const parent = makeTask("parent");
    const focused = makeTask("focused", ["parent"]);
    const child = makeTask("child", ["focused"]);
    const chain = buildCatchUpChain(
      "focused",
      [parent, focused, child],
      DEFAULT_TASK_STATUSES
    )!;
    const notes: Record<string, string> = {
      parent: SKILL_NOTE,
      focused: LEGACY_NOTE,
      child: "",
    };
    const text = renderCatchUpText(
      chain,
      (task) => parseNoteSections(notes[task.id]),
      (task) => task.id
    );
    expect(text).toContain("=== Project: parent (parent.md)");
    expect(text).toContain("## Roadmap\n1. Measured T1/T2 → CHIP");
    expect(text).toContain("### 2026-12-04 — Reordered analysis");
    expect(text).toContain("(1 older entries)");
    expect(text).toContain("=== Focused: focused");
    expect(text).toContain("### 2026-11-22 — View review files ready");
    expect(text).toContain("=== Subtask: child");
    expect(text).toContain("(no log entries)");
  });
});
