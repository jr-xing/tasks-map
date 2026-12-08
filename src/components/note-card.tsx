import React, { useCallback, useContext, useEffect, useRef } from "react";
import { Component, Keymap, MarkdownRenderer } from "obsidian";
import {
  NoteCardMeasureContext,
  TaskFocusActionsContext,
} from "src/contexts/context";
import { useApp } from "src/hooks/hooks";
import { describeEntryAge } from "src/lib/catch-up";
import { NoteCardData, NoteCardSection } from "src/lib/note-cards";
import { getTodayDate } from "src/lib/utils";
import { t } from "../i18n";

interface NoteCardBodyProps {
  section: NoteCardSection;
  sourcePath: string;
}

/** A section's raw note text, rendered, faded out where it is cut off. */
function NoteCardBody({ section, sourcePath }: NoteCardBodyProps) {
  const app = useApp();
  const report = useContext(NoteCardMeasureContext);
  const ref = useRef<HTMLDivElement>(null);
  const { markdown, bodyHeight, clipped, measureKey } = section;
  const clippedRef = useRef(clipped);
  const measureKeyRef = useRef(measureKey);
  const reportRef = useRef(report);
  useEffect(() => {
    measureKeyRef.current = measureKey;
    reportRef.current = report;
  });

  /**
   * Report the text's full rendered height (the layout then keeps exactly
   * that room), and fade the last line if it still runs past its space.
   */
  const updateFade = useCallback(() => {
    const el = ref.current;
    if (!el || !el.isConnected) return;
    // scrollHeight is the full text height even where max-height cuts it.
    if (el.childElementCount > 0) {
      reportRef.current?.(measureKeyRef.current, el.scrollHeight);
    }
    el.classList.toggle(
      "tasks-map-note-card-body--clipped",
      clippedRef.current || el.scrollHeight > el.clientHeight + 3
    );
  }, []);

  // A new length or text size changes only the space, not the text.
  useEffect(() => {
    clippedRef.current = clipped;
    const el = ref.current;
    if (!el) return;
    el.style.setProperty("--tasks-map-note-card-body", `${bodyHeight}px`);
    const frame = window.requestAnimationFrame(updateFade);
    return () => window.cancelAnimationFrame(frame);
  }, [bodyHeight, clipped, measureKey, updateFade]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.replaceChildren();
    const component = new Component();
    component.load();
    let active = true;
    // Embeds, task widgets and images fill in after rendering: re-measure
    // whenever any block of the text changes size, or a block is added.
    const resized = new ResizeObserver(() => updateFade());
    const watchBlocks = () => {
      for (const block of Array.from(el.children)) resized.observe(block);
    };
    const added = new MutationObserver(() => {
      watchBlocks();
      updateFade();
    });
    const render = async () => {
      await MarkdownRenderer.render(app, markdown, el, sourcePath, component);
      if (!active) return;
      // The map is for reading: ticking a box here would not save it.
      el.querySelectorAll<HTMLInputElement>("input[type=checkbox]").forEach(
        (box) => {
          box.disabled = true;
        }
      );
      watchBlocks();
      added.observe(el, { childList: true });
      updateFade();
    };
    void render();
    return () => {
      active = false;
      resized.disconnect();
      added.disconnect();
      component.unload();
    };
  }, [app, markdown, sourcePath, updateFade]);

  if (!markdown) return null;
  return (
    <div
      ref={ref}
      className="tasks-map-note-card-body markdown-rendered"
      data-source-path={sourcePath}
    />
  );
}

function SectionLabel({ section }: { section: NoteCardSection }) {
  if (section.kind === "roadmap") {
    return (
      <div
        className="tasks-map-note-card-label"
        title={t("note_cards.open_catch_up")}
      >
        {t("catch_up.roadmap")}
      </div>
    );
  }
  const age = section.date
    ? describeEntryAge(section.date, getTodayDate())
    : null;
  return (
    <div
      className="tasks-map-note-card-label"
      title={t("note_cards.open_catch_up")}
    >
      <span className="tasks-map-note-card-date">
        {section.date ?? t("catch_up.undated")}
      </span>
      {age && (
        <span className="tasks-map-note-card-age">
          {t(`catch_up.age_${age.unit}`, { count: age.count })}
        </span>
      )}
      {section.title && (
        <span className="tasks-map-note-card-title">{section.title}</span>
      )}
    </div>
  );
}

interface NoteCardProps {
  taskId: string;
  data: NoteCardData;
}

/**
 * The roadmap and latest log entry of a task note, shown with its card in
 * focus views. Clicking it opens the catch-up tab; links open their note.
 */
export function NoteCard({ taskId, data }: NoteCardProps) {
  const app = useApp();
  const actions = useContext(TaskFocusActionsContext);
  const setSizeVars = useCallback(
    (element: HTMLDivElement | null) => {
      if (!element) return;
      element.style.setProperty(
        "--tasks-map-note-card-width",
        `${data.width}px`
      );
      element.style.setProperty(
        "--tasks-map-note-card-height",
        `${data.height}px`
      );
    },
    [data.width, data.height]
  );

  const handleClick = useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      event.stopPropagation();
      const link = (event.target as HTMLElement).closest<HTMLAnchorElement>(
        "a.internal-link, a.external-link"
      );
      if (link?.classList.contains("external-link")) return;
      if (link) {
        event.preventDefault();
        const href = link.dataset.href ?? link.getAttribute("href") ?? "";
        if (!href) return;
        const paneType = Keymap.isModEvent(event.nativeEvent);
        void app.workspace.openLinkText(
          href,
          data.sourcePath,
          typeof paneType === "string" ? paneType : "tab"
        );
        return;
      }
      actions?.showCatchUp(taskId);
    },
    [actions, app, data.sourcePath, taskId]
  );

  return (
    <div
      ref={setSizeVars}
      className="tasks-map-note-card nodrag"
      onClick={handleClick}
    >
      {data.sections.map((section) => (
        <div
          key={section.kind}
          className={`tasks-map-note-card-section tasks-map-note-card-section--${section.kind}`}
        >
          <SectionLabel section={section} />
          <NoteCardBody section={section} sourcePath={data.sourcePath} />
        </div>
      ))}
    </div>
  );
}

interface NoteCardFrameProps {
  taskId: string;
  noteCard: NoteCardData | undefined;
  children: React.ReactNode;
}

/** The task card with its note card under it (or beside it). */
export function NoteCardFrame({
  taskId,
  noteCard,
  children,
}: NoteCardFrameProps) {
  const gap = noteCard?.gap;
  const after = noteCard?.after;
  const fontSize = noteCard?.fontSize;
  const lineHeight = noteCard?.lineHeight;
  const setFrameVars = useCallback(
    (element: HTMLDivElement | null) => {
      if (!element || gap === undefined) return;
      const vars: [string, number | undefined][] = [
        ["--tasks-map-note-card-gap", gap],
        ["--tasks-map-note-card-after", after],
        ["--tasks-map-note-card-font", fontSize],
        ["--tasks-map-note-card-line", lineHeight],
      ];
      for (const [name, value] of vars) {
        element.style.setProperty(name, `${value ?? 0}px`);
      }
    },
    [gap, after, fontSize, lineHeight]
  );
  if (!noteCard) return <>{children}</>;
  return (
    <div
      ref={setFrameVars}
      className={`tasks-map-note-frame tasks-map-note-frame--${noteCard.side}`}
    >
      {children}
      {/* The stem: a thin line from the task card into its note card. */}
      <div className="tasks-map-note-stem">
        <NoteCard taskId={taskId} data={noteCard} />
      </div>
    </div>
  );
}
