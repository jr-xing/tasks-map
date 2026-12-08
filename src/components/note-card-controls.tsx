import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  MINIMAL_ROW_WIDTH_MAX,
  MINIMAL_ROW_WIDTH_MIN,
  MINIMAL_ROW_WIDTH_STEP,
} from "src/lib/layout/dimensions";
import {
  NOTE_CARD_FONT_SIZE_MAX,
  NOTE_CARD_FONT_SIZE_MIN,
  NOTE_CARD_LINE_OPTIONS,
  NOTE_CARD_WIDTH_MAX,
  NOTE_CARD_WIDTH_MIN,
  NOTE_CARD_WIDTH_STEP,
} from "src/lib/note-cards";
import type { TasksMapSettings } from "src/types/settings";
import { t } from "../i18n";

/** Wait this long after a slider stops before re-laying out the map. */
const SLIDER_COMMIT_DELAY = 250;

export type NoteCardStylePatch = Partial<
  Pick<
    TasksMapSettings,
    "noteCardMaxLines" | "noteCardFontSize" | "noteCardWidth" | "taskCardWidth"
  >
>;

interface NoteCardControlsProps {
  maxLines: number;
  fontSize: number;
  noteWidth: number;
  /** Task row width; left out where cards have a fixed width. */
  taskWidth?: number;
  onChange: (_patch: NoteCardStylePatch) => void;
}

interface CommitSliderProps {
  label: string;
  title: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onCommit: (_value: number) => void;
}

/**
 * A slider that follows the hand at once but commits its value only after
 * it rests, so the map is laid out once, not on every step.
 */
function CommitSlider({
  label,
  title,
  min,
  max,
  step,
  value,
  onCommit,
}: CommitSliderProps) {
  const [shown, setShown] = useState(value);
  const [synced, setSynced] = useState(value);
  const timerRef = useRef<number | null>(null);
  // Follow the setting when it changes elsewhere (settings tab, other map).
  if (value !== synced) {
    setSynced(value);
    setShown(value);
  }

  useEffect(
    () => () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    },
    []
  );

  const handleChange = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      const next = Number(event.target.value);
      setShown(next);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        onCommit(next);
      }, SLIDER_COMMIT_DELAY);
    },
    [onCommit]
  );

  return (
    <label className="tasks-map-note-card-controls__label" title={title}>
      {label}
      <input
        type="range"
        className="tasks-map-note-card-controls__slider"
        min={min}
        max={max}
        step={step}
        value={shown}
        onChange={handleChange}
      />
      <span className="tasks-map-note-card-controls__value">{shown}px</span>
    </label>
  );
}

/** How much of each note card shows, its text size, and card widths. */
export function NoteCardControls({
  maxLines,
  fontSize,
  noteWidth,
  taskWidth,
  onChange,
}: NoteCardControlsProps) {
  const handleFontSize = useCallback(
    (value: number) => onChange({ noteCardFontSize: value }),
    [onChange]
  );
  const handleNoteWidth = useCallback(
    (value: number) => onChange({ noteCardWidth: value }),
    [onChange]
  );
  const handleTaskWidth = useCallback(
    (value: number) => onChange({ taskCardWidth: value }),
    [onChange]
  );

  return (
    <div className="tasks-map-note-card-controls">
      <span className="tasks-map-note-card-controls__label">
        {t("note_cards.lines")}
      </span>
      <div
        className="tasks-map-note-card-controls__segments"
        role="radiogroup"
        aria-label={t("note_cards.lines")}
      >
        {NOTE_CARD_LINE_OPTIONS.map((option) => (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={option === maxLines}
            title={
              option === 0
                ? t("note_cards.lines_all_desc")
                : t("note_cards.lines_desc", { count: option })
            }
            className={[
              "tasks-map-note-card-controls__segment",
              option === maxLines &&
                "tasks-map-note-card-controls__segment--active",
            ]
              .filter(Boolean)
              .join(" ")}
            onClick={() => onChange({ noteCardMaxLines: option })}
          >
            {option === 0 ? t("note_cards.lines_all") : option}
          </button>
        ))}
      </div>
      <CommitSlider
        label={t("note_cards.text")}
        title={t("note_cards.font_size")}
        min={NOTE_CARD_FONT_SIZE_MIN}
        max={NOTE_CARD_FONT_SIZE_MAX}
        step={0.5}
        value={fontSize}
        onCommit={handleFontSize}
      />
      <CommitSlider
        label={t("note_cards.width")}
        title={t("note_cards.width_desc")}
        min={NOTE_CARD_WIDTH_MIN}
        max={NOTE_CARD_WIDTH_MAX}
        step={NOTE_CARD_WIDTH_STEP}
        value={noteWidth}
        onCommit={handleNoteWidth}
      />
      {taskWidth !== undefined && (
        <CommitSlider
          label={t("note_cards.task_width")}
          title={t("settings.task_card_width_desc")}
          min={MINIMAL_ROW_WIDTH_MIN}
          max={MINIMAL_ROW_WIDTH_MAX}
          step={MINIMAL_ROW_WIDTH_STEP}
          value={taskWidth}
          onCommit={handleTaskWidth}
        />
      )}
    </div>
  );
}
