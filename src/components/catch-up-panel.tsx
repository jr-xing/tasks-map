import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  ArrowUpRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Columns2,
  X,
} from "lucide-react";
import {
  CATCH_UP_ZOOM_MAX,
  CATCH_UP_ZOOM_MIN,
  describeEntryAge,
  LogEntry,
  NoteSections,
  openEarlierPane,
} from "src/lib/catch-up";
import { getStatusById, TaskStatusConfig } from "src/lib/status-config";
import { CATCH_UP_WIDTHS, CatchUpWidth } from "src/types/settings";
import { BaseTask } from "src/types/task";
import { t } from "../i18n";

/**
 * Keep in step with global.css: column gap, and card padding + border +
 * the 4px of slack that keeps an exact fit from wrapping under zoom.
 */
const COLUMN_GAP = 10;
const CARD_CHROME = 26;
/** The rail's indent in front of each card. */
const CARD_INSET = 18;

export type CatchUpRole = "project" | "parent" | "focused" | "subtask";

export interface CatchUpCardData {
  task: BaseTask;
  role: CatchUpRole;
  sections: NoteSections;
}

export interface CatchUpActions {
  /** Re-center the tab on a task. */
  focus(_task: BaseTask): void;
  /** Show the focused task's path through another of its parents. */
  followParent(_parent: BaseTask): void;
  /** Open the note, at `line` when given. */
  openNote(
    _task: BaseTask,
    _line: number | null,
    _event: React.MouseEvent
  ): void;
  hover(_task: BaseTask, _event: React.MouseEvent, _el: HTMLElement): void;
  /** Render markdown into `el`; returns the cleanup. */
  renderMarkdown(
    _el: HTMLElement,
    _markdown: string,
    _sourcePath: string
  ): () => void;
}

export interface CatchUpPanelProps {
  width: CatchUpWidth;
  onWidthChange: (_width: CatchUpWidth) => void;
  /** Scale of the cards (1 = 100%); the toolbar stays at full size. */
  zoom: number;
  onZoomChange: (_zoom: number) => void;
  /** Called before paint once a new zoom and its column fit are applied. */
  onZoomApplied?: () => void;
  path: CatchUpCardData[];
  subtasks: CatchUpCardData[];
  otherParents: BaseTask[];
  statuses: TaskStatusConfig[];
  today: string;
  titleOf: (_task: BaseTask) => string;
  actions: CatchUpActions;
}

interface MarkdownBlockProps {
  markdown: string;
  sourcePath: string;
  actions: CatchUpActions;
}

function MarkdownBlock({ markdown, sourcePath, actions }: MarkdownBlockProps) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    return actions.renderMarkdown(el, markdown, sourcePath);
  }, [actions, markdown, sourcePath]);
  return (
    <div
      className="tasks-map-catch-up-markdown markdown-rendered"
      data-source-path={sourcePath}
      ref={ref}
    />
  );
}

function StatusDot({ color, label }: { color: string; label: string }) {
  const ref = useCallback(
    (el: HTMLElement | null) =>
      el?.style.setProperty("--tasks-map-status-color", color),
    [color]
  );
  return (
    <span
      className="tasks-map-catch-up-dot"
      ref={ref}
      aria-label={label}
      title={label}
    />
  );
}

interface LogPaneProps {
  task: BaseTask;
  entries: LogEntry[];
  /** Where the pane sits on the card, left to right. */
  position: number;
  index: number;
  today: string;
  onIndex: (_position: number, _index: number) => void;
  onOpenEarlier: (() => void) | null;
  onClose: ((_position: number) => void) | null;
  actions: CatchUpActions;
}

function LogPane({
  task,
  entries,
  position,
  index,
  today,
  onIndex,
  onOpenEarlier,
  onClose,
  actions,
}: LogPaneProps) {
  const entry = entries[index];
  const earlier = useCallback(
    () => onIndex(position, index + 1),
    [onIndex, position, index]
  );
  const later = useCallback(
    () => onIndex(position, index - 1),
    [onIndex, position, index]
  );
  const close = useCallback(() => onClose?.(position), [onClose, position]);
  const openAtEntry = useCallback(
    (event: React.MouseEvent) => actions.openNote(task, entry.line, event),
    [actions, task, entry.line]
  );
  const age = entry.date ? describeEntryAge(entry.date, today) : null;

  return (
    <div className="tasks-map-catch-up-col is-log">
      <div className="tasks-map-catch-up-col-head">
        <span className="tasks-map-catch-up-entry-date">
          {entry.date ?? t("catch_up.undated")}
        </span>
        {age && (
          <span className="tasks-map-catch-up-entry-age">
            {t(`catch_up.age_${age.unit}`, { count: age.count })}
          </span>
        )}
        {entry.title && (
          <span className="tasks-map-catch-up-entry-title">{entry.title}</span>
        )}
        <span className="tasks-map-catch-up-pane-controls">
          <button
            className="tasks-map-catch-up-icon"
            onClick={earlier}
            disabled={index >= entries.length - 1}
            aria-label={t("catch_up.earlier")}
            title={t("catch_up.earlier")}
          >
            <ChevronLeft size={14} />
          </button>
          <span className="tasks-map-catch-up-position">
            {t("catch_up.position", {
              index: entries.length - index,
              count: entries.length,
            })}
          </span>
          <button
            className="tasks-map-catch-up-icon"
            onClick={later}
            disabled={index <= 0}
            aria-label={t("catch_up.later")}
            title={t("catch_up.later")}
          >
            <ChevronRight size={14} />
          </button>
          {onOpenEarlier && (
            <button
              className="tasks-map-catch-up-icon"
              onClick={onOpenEarlier}
              aria-label={t("catch_up.open_earlier_beside")}
              title={t("catch_up.open_earlier_beside")}
            >
              <Columns2 size={14} />
            </button>
          )}
          <button
            className="tasks-map-catch-up-icon"
            onClick={openAtEntry}
            aria-label={t("catch_up.open_entry")}
            title={t("catch_up.open_entry")}
          >
            <ArrowUpRight size={14} />
          </button>
          {onClose && (
            <button
              className="tasks-map-catch-up-icon"
              onClick={close}
              aria-label={t("catch_up.close_pane")}
              title={t("catch_up.close_pane")}
            >
              <X size={14} />
            </button>
          )}
        </span>
      </div>
      {entry.body ? (
        <MarkdownBlock
          markdown={entry.body}
          sourcePath={task.link || task.id}
          actions={actions}
        />
      ) : (
        <div className="tasks-map-catch-up-empty">
          {t("catch_up.empty_entry")}
        </div>
      )}
    </div>
  );
}

interface CatchUpCardProps {
  data: CatchUpCardData;
  statuses: TaskStatusConfig[];
  today: string;
  titleOf: (_task: BaseTask) => string;
  actions: CatchUpActions;
}

function CatchUpCard({
  data,
  statuses,
  today,
  titleOf,
  actions,
}: CatchUpCardProps) {
  const { task, role, sections } = data;
  const compact = role === "subtask";
  const entries = sections.log;
  // Each pane keeps an id so its column survives others opening or closing.
  const [panes, setPanes] = useState<{ id: number; index: number }[]>([
    { id: 0, index: 0 },
  ]);
  const nextPaneIdRef = useRef(1);
  const [collapsed, setCollapsed] = useState(false);
  const [clamped, setClamped] = useState(compact);
  const status = getStatusById(task.status, statuses);
  // The log can shrink while the tab is open; keep every pane in range.
  const shown = panes.map((pane) => ({
    ...pane,
    index: Math.min(pane.index, Math.max(0, entries.length - 1)),
  }));
  const shownIndexes = shown.map((pane) => pane.index);

  const handleTitle = useCallback(
    (event: React.MouseEvent) => {
      if (role === "focused") actions.openNote(task, null, event);
      else actions.focus(task);
    },
    [actions, role, task]
  );
  const handleHover = useCallback(
    (event: React.MouseEvent<HTMLElement>) =>
      actions.hover(task, event, event.currentTarget),
    [actions, task]
  );
  const handleOpen = useCallback(
    (event: React.MouseEvent) => actions.openNote(task, null, event),
    [actions, task]
  );
  const toggleCollapsed = useCallback(() => setCollapsed((v) => !v), []);
  const toggleClamped = useCallback(() => setClamped((v) => !v), []);
  const openEarlier = useCallback(
    () =>
      setPanes((current) => {
        const opened = openEarlierPane(
          current.map((pane) => pane.index),
          entries.length
        );
        if (!opened) return current;
        const index = opened[opened.length - 1];
        return [...current, { id: nextPaneIdRef.current++, index }];
      }),
    [entries.length]
  );
  const canOpenEarlier = openEarlierPane(shownIndexes, entries.length) !== null;
  const setPaneIndex = useCallback(
    (position: number, next: number) =>
      setPanes((current) =>
        current.map((pane, i) =>
          i === position ? { ...pane, index: next } : pane
        )
      ),
    []
  );
  const closePane = useCallback(
    (position: number) =>
      setPanes((current) => current.filter((_, i) => i !== position)),
    []
  );

  // The card is as wide as the columns it holds (up to what fits on a
  // row), so a wrapped row doesn't leave the card stretched and half empty.
  const columnCount =
    (sections.roadmap || !compact ? 1 : 0) + Math.max(1, shown.length);
  const cardRef = useCallback(
    (el: HTMLElement | null) =>
      el?.style.setProperty("--tasks-map-catch-up-cols", String(columnCount)),
    [columnCount]
  );

  const classes = ["tasks-map-catch-up-card", `is-${role}`];
  if (collapsed) classes.push("is-collapsed");
  if (compact && clamped) classes.push("is-clamped");

  return (
    <section className={classes.join(" ")} ref={cardRef}>
      <header className="tasks-map-catch-up-card-head">
        <button
          className="tasks-map-catch-up-icon tasks-map-catch-up-collapse"
          onClick={toggleCollapsed}
          aria-label={t(collapsed ? "catch_up.expand" : "catch_up.collapse")}
        >
          <ChevronDown size={14} />
        </button>
        <StatusDot color={status.color} label={status.label} />
        <span className="tasks-map-catch-up-role">
          {t(`catch_up.role_${role}`)}
        </span>
        <button
          className="tasks-map-catch-up-title"
          onClick={handleTitle}
          onMouseOver={handleHover}
          title={t(
            role === "focused" ? "catch_up.open_note" : "catch_up.focus_here"
          )}
        >
          {titleOf(task)}
        </button>
        <button
          className="tasks-map-catch-up-icon"
          onClick={handleOpen}
          aria-label={t("catch_up.open_note")}
          title={t("catch_up.open_note")}
        >
          <ArrowUpRight size={14} />
        </button>
      </header>
      {!collapsed && (
        <div className="tasks-map-catch-up-card-body">
          {/* Roadmap, then log entries newest first; columns wrap. */}
          <div className="tasks-map-catch-up-columns">
            {(sections.roadmap || !compact) && (
              <div
                className={`tasks-map-catch-up-col is-roadmap${
                  sections.roadmap ? "" : " is-empty"
                }`}
              >
                <div className="tasks-map-catch-up-col-head">
                  <span className="tasks-map-catch-up-label">
                    {t("catch_up.roadmap")}
                  </span>
                </div>
                {sections.roadmap ? (
                  <MarkdownBlock
                    markdown={sections.roadmap}
                    sourcePath={task.link || task.id}
                    actions={actions}
                  />
                ) : (
                  <div className="tasks-map-catch-up-empty">
                    {t("catch_up.no_roadmap")}
                  </div>
                )}
              </div>
            )}
            {entries.length === 0 ? (
              <div className="tasks-map-catch-up-col is-log is-empty">
                <div className="tasks-map-catch-up-col-head">
                  <span className="tasks-map-catch-up-label">
                    {t("catch_up.log")}
                  </span>
                </div>
                <div className="tasks-map-catch-up-empty">
                  {t("catch_up.no_log")}
                </div>
              </div>
            ) : (
              shown.map(({ id, index }, position) => (
                <LogPane
                  key={id}
                  task={task}
                  entries={entries}
                  position={position}
                  index={index}
                  today={today}
                  onIndex={setPaneIndex}
                  onOpenEarlier={
                    position === shown.length - 1 && canOpenEarlier
                      ? openEarlier
                      : null
                  }
                  onClose={shown.length > 1 ? closePane : null}
                  actions={actions}
                />
              ))
            )}
          </div>
          {compact && entries.length > 0 && (
            <button className="tasks-map-catch-up-more" onClick={toggleClamped}>
              {t(clamped ? "catch_up.show_all" : "catch_up.show_less")}
            </button>
          )}
        </div>
      )}
    </section>
  );
}

/** The catch-up tab: the path from the project to a task, then its subtasks. */
interface WidthPickerProps {
  width: CatchUpWidth;
  onChange: (_width: CatchUpWidth) => void;
}

function WidthPicker({ width, onChange }: WidthPickerProps) {
  const handleClick = useCallback(
    (event: React.MouseEvent<HTMLButtonElement>) =>
      onChange(event.currentTarget.dataset.width as CatchUpWidth),
    [onChange]
  );
  return (
    <div className="tasks-map-catch-up-tool">
      <span className="tasks-map-catch-up-label">{t("catch_up.width")}</span>
      <div className="tasks-map-catch-up-segments" role="group">
        {CATCH_UP_WIDTHS.map((option) => (
          <button
            key={option}
            data-width={option}
            className={`tasks-map-catch-up-segment${
              option === width ? " is-active" : ""
            }`}
            aria-pressed={option === width}
            onClick={handleClick}
          >
            {t(`catch_up.width_${option}`)}
          </button>
        ))}
      </div>
    </div>
  );
}

interface ZoomControlProps {
  zoom: number;
  onChange: (_zoom: number) => void;
}

function ZoomControl({ zoom, onChange }: ZoomControlProps) {
  const percent = Math.round(zoom * 100);
  const handleSlide = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) =>
      onChange(Number(event.currentTarget.value) / 100),
    [onChange]
  );
  const reset = useCallback(() => onChange(1), [onChange]);
  return (
    <div className="tasks-map-catch-up-zoom" title={t("catch_up.zoom_hint")}>
      <span className="tasks-map-catch-up-label">{t("catch_up.zoom")}</span>
      <input
        type="range"
        className="slider tasks-map-catch-up-zoom-slider"
        min={CATCH_UP_ZOOM_MIN * 100}
        max={CATCH_UP_ZOOM_MAX * 100}
        step={5}
        value={percent}
        onChange={handleSlide}
        aria-label={t("catch_up.zoom")}
      />
      <button
        className="tasks-map-catch-up-zoom-value"
        onClick={reset}
        title={t("catch_up.zoom_reset")}
      >
        {percent}%
      </button>
    </div>
  );
}

export default function CatchUpPanel({
  width,
  onWidthChange,
  zoom,
  onZoomChange,
  onZoomApplied,
  path,
  subtasks,
  otherParents,
  statuses,
  today,
  titleOf,
  actions,
}: CatchUpPanelProps) {
  const focused = path[path.length - 1];
  const focusedRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  // CSS zoom on the cards' wrapper. Inside it, widths are measured in its own
  // (unzoomed) pixels, so zooming out leaves room for more columns per row.
  useLayoutEffect(() => {
    rootRef.current?.style.setProperty(
      "--tasks-map-catch-up-zoom",
      String(zoom)
    );
  }, [zoom]);

  // How many columns fit on one row of a card; cards size themselves to
  // min(their columns, this). Recomputed when the tab, width or zoom changes.
  useLayoutEffect(() => {
    const root = rootRef.current?.querySelector<HTMLElement>(
      ".tasks-map-catch-up-content"
    );
    if (!root) return;
    const update = () => {
      const style = getComputedStyle(root);
      const fontSize = parseFloat(style.fontSize) || 16;
      const column =
        parseFloat(style.getPropertyValue("--tasks-map-catch-up-col")) *
        fontSize;
      const available = root.clientWidth - CARD_INSET;
      const fit = Math.max(
        1,
        Math.floor(
          (available - CARD_CHROME + COLUMN_GAP) / (column + COLUMN_GAP)
        )
      );
      // Only on change: resizing cards can toggle the scrollbar, which
      // would otherwise feed back into this observer.
      const value = String(fit);
      if (root.style.getPropertyValue("--tasks-map-catch-up-fit") !== value) {
        root.style.setProperty("--tasks-map-catch-up-fit", value);
      }
    };
    update();
    let frame: number | null = null;
    const observer = new ResizeObserver(() => {
      if (frame !== null) return;
      frame = window.requestAnimationFrame(() => {
        frame = null;
        update();
      });
    });
    observer.observe(root);
    return () => {
      observer.disconnect();
      if (frame !== null) window.cancelAnimationFrame(frame);
    };
  }, [width, zoom]);
  // Declared after the fit effect so it runs once the columns are re-fitted.
  useLayoutEffect(() => {
    onZoomApplied?.();
  }, [zoom, onZoomApplied]);
  useEffect(() => {
    focusedRef.current?.scrollIntoView({ block: "start" });
  }, [focused?.task.id]);

  return (
    <div className={`tasks-map-catch-up is-width-${width}`} ref={rootRef}>
      <div className="tasks-map-catch-up-toolbar">
        <WidthPicker width={width} onChange={onWidthChange} />
        <ZoomControl zoom={zoom} onChange={onZoomChange} />
      </div>
      <div className="tasks-map-catch-up-content">
        <div className="tasks-map-catch-up-path">
          {path.map((data) => (
            <div
              className="tasks-map-catch-up-step"
              key={data.task.id}
              ref={data === focused ? focusedRef : undefined}
            >
              {data === focused && otherParents.length > 0 && (
                <div className="tasks-map-catch-up-also">
                  <span>{t("catch_up.also_under")}</span>
                  {otherParents.map((parent) => (
                    <button
                      key={parent.id}
                      className="tasks-map-catch-up-chip"
                      onClick={() => actions.followParent(parent)}
                      title={t("catch_up.follow_parent")}
                    >
                      {titleOf(parent)}
                    </button>
                  ))}
                </div>
              )}
              <CatchUpCard
                data={data}
                statuses={statuses}
                today={today}
                titleOf={titleOf}
                actions={actions}
              />
            </div>
          ))}
        </div>
        {subtasks.length > 0 && (
          <div className="tasks-map-catch-up-subtasks">
            <div className="tasks-map-catch-up-label">
              {t("catch_up.subtasks", { count: subtasks.length })}
            </div>
            <div className="tasks-map-catch-up-grid">
              {subtasks.map((data) => (
                <CatchUpCard
                  key={data.task.id}
                  data={data}
                  statuses={statuses}
                  today={today}
                  titleOf={titleOf}
                  actions={actions}
                />
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
