import React, { useCallback, useContext, useEffect, useRef } from "react";
import { Component, Keymap, MarkdownRenderer } from "obsidian";
import { TaskFocusActionsContext } from "src/contexts/context";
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
  const ref = useRef<HTMLDivElement>(null);
  const { markdown, bodyHeight, clipped } = section;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.setProperty("--tasks-map-note-card-body", `${bodyHeight}px`);
    el.replaceChildren();
    const component = new Component();
    component.load();
    let active = true;
    const render = async () => {
      await MarkdownRenderer.render(app, markdown, el, sourcePath, component);
      if (!active) return;
      // The map is for reading: ticking a box here would not save it.
      el.querySelectorAll<HTMLInputElement>("input[type=checkbox]").forEach(
        (box) => {
          box.disabled = true;
        }
      );
      el.classList.toggle(
        "tasks-map-note-card-body--clipped",
        clipped || el.scrollHeight > el.clientHeight + 3
      );
    };
    void render();
    return () => {
      active = false;
      component.unload();
    };
  }, [app, markdown, sourcePath, bodyHeight, clipped]);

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
  if (!noteCard) return <>{children}</>;
  return (
    <div
      className={`tasks-map-note-frame tasks-map-note-frame--${noteCard.side}`}
    >
      {children}
      <NoteCard taskId={taskId} data={noteCard} />
    </div>
  );
}
