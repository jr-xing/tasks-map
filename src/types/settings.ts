import { Language } from "../i18n";
import { FilterState } from "./filter-state";
import { TagColorPalette } from "../lib/tag-color-manager";
import {
  TaskPriorityConfig,
  cloneDefaultPriorities,
} from "../lib/priority-config";
import { DEFAULT_TASKNOTES_TYPE_SCHEMA_PATH } from "../lib/tasknotes-type-schema";
import { TaskStatusConfig, cloneDefaultStatuses } from "../lib/status-config";
import type { TaskAttachmentKind } from "./base-task";

export type PriorityAccentPosition = "top" | "right";
/**
 * "minimal" draws flat cards that show colours and key indicators and reveal
 * their buttons on hover; "comfortable" and "compact" are the classic cards.
 */
export type NodeDensity = "minimal" | "comfortable" | "compact";
/**
 * "graph" is the dagre dependency graph; "tree" is the git-style lane view;
 * "branches" draws projects, groups and branches as summary cards with
 * their tasks as slim rows.
 */
export type LayoutMode = "graph" | "tree" | "branches";
/**
 * How the task context strip above a note's body looks: "map" shows the
 * parent path, siblings and subtasks on up to three lines; "breadcrumb" is
 * one line whose separators open sibling and subtask menus.
 */
export type NoteContextStyle = "off" | "map" | "breadcrumb";
/** Column width in the catch-up tab; `full` stretches columns to fill. */
export type CatchUpWidth = "narrow" | "normal" | "wide" | "full";
export const CATCH_UP_WIDTHS: CatchUpWidth[] = [
  "narrow",
  "normal",
  "wide",
  "full",
];
export type LayoutDirectionSetting = "Horizontal" | "Vertical";
/**
 * How task group zones sit on the map: "rows" stacks them as bands of equal
 * width with projects left to right, tops aligned; "columns" sets them side
 * by side with projects top to bottom, left edges aligned; "grid" puts them
 * in a grid and packs each zone's projects tightly.
 */
export type TaskGroupArrangement = "rows" | "columns" | "grid";
export type NoteTaskTitleSource = "filename" | "frontmatter";
export type TaskOrganizerAiProvider = "openai" | "anthropic" | "google";
export type TaskOrganizerOrphans = "skip" | "unassigned";

export const DEFAULT_QUICK_COMMENTS_PROPERTY_NAME = "quick-comments";

/**
 * Frontmatter properties that describe a project's branch structure. All of
 * them are optional in notes; the map falls back to the parent links alone.
 */
export interface BranchPropertySettings {
  /** Property marking a note's role, e.g. `kind`. */
  kindProperty: string;
  /** Value of {@link kindProperty} that marks a branch, e.g. `area`. */
  branchValue: string;
  /** Property linking a branch to its next step, e.g. `next`. */
  nextProperty: string;
  /** Property naming who a task is waiting on, e.g. `waitingOn`. */
  waitingOnProperty: string;
  /** Property linking a note to other notes that also use it, e.g. `related`. */
  relatedProperty: string;
  /**
   * Property whose first value groups a long list of sibling tasks into
   * clusters in the Branches layout, e.g. `contexts`.
   */
  groupProperty: string;
  /**
   * Property naming the task group a project belongs to, e.g. `taskGroup`.
   * Subtasks without their own value use their project's group.
   */
  taskGroupProperty: string;
}

export const DEFAULT_BRANCH_PROPERTIES: BranchPropertySettings = {
  kindProperty: "kind",
  branchValue: "area",
  nextProperty: "next",
  waitingOnProperty: "waitingOn",
  relatedProperty: "related",
  groupProperty: "contexts",
  taskGroupProperty: "taskGroup",
};

export interface FilterPreset {
  id: string;
  name: string;
  filter: FilterState;
}

export interface TasksMapSettings {
  autoRefresh: boolean;
  showPriorities: boolean;
  priorityAccentPosition: PriorityAccentPosition;
  showTags: boolean;
  showStatusCounts: boolean;
  visibleAttachmentKinds: TaskAttachmentKind[];
  nodeDensity: NodeDensity;

  // Defaults for new map tabs; each tab can override both.
  layoutMode: LayoutMode;
  layoutDirection: LayoutDirectionSetting;
  edgeStyle: "Bezier" | "Straight" | "SmoothStep";
  smoothStepRadius: number;
  linkingStyle: "individual" | "csv" | "dataview";

  debugVisualization: boolean;

  // Note-based task detection
  // Which frontmatter property marks a note as a task, and the value to match.
  // Example: property "tags" + value "task", or property "type" + value "task".
  noteTaskPropertyName: string;
  noteTaskPropertyValue: string;
  // Controls the presentation label used for note-based tasks. Task identity
  // and link targets remain filename/path based.
  noteTaskTitleSource: NoteTaskTitleSource;
  noteTaskTitleProperty: string;
  noteTaskDatePrefixEnabled: boolean;
  noteTaskCreatedDateProperty: string;
  quickCommentsPropertyName: string;
  // Which frontmatter property holds this note's dependencies (a list of note
  // links or { uid } objects). Example: "blockedBy" or "projects".
  noteDependencyProperty: string;
  // Branch structure properties (see BranchPropertySettings).
  branchProperties: BranchPropertySettings;
  // When true, a map opens folded to branch level: branch cards show their
  // summary and their tasks stay hidden until the branch is unfolded.
  foldToBranches: boolean;
  // When true, folding or unfolding a card glides the map into its new
  // layout instead of jumping.
  animateFolding: boolean;
  // Task context strip shown between a note's properties and its body.
  noteContextStyle: NoteContextStyle;
  // Width of the roadmap and log columns in the catch-up tab.
  catchUpWidth: CatchUpWidth;
  // Zoom of the catch-up tab's cards (1 = 100%); Ctrl+scroll or the slider.
  catchUpZoom: number;
  // In focus views, show each open task note's roadmap and latest log
  // entry in a small card under its task card.
  showNoteCards: boolean;
  // Lines each note card section shows before fading out; 0 shows it all.
  noteCardMaxLines: number;
  // Text size of note cards, in px.
  noteCardFontSize: number;
  // Width of note cards, in px.
  noteCardWidth: number;
  // Width of minimal task rows, in px (branch and project cards follow).
  taskCardWidth: number;
  // Draw each task group as a labelled zone when a map shows two or more.
  showTaskGroups: boolean;
  taskGroupArrangement: TaskGroupArrangement;
  // Task groups listed here come first, in this order; the rest follow
  // alphabetically and tasks without a group come last.
  taskGroupOrder: string[];

  // Width (in pixels) of the left sidebar holding the unlinked-tasks
  // and project-tree panels.
  sidebarWidth: number;

  // Height (in pixels) of the resizable Kanban overlay.
  kanbanPanelHeight: number;
  // Kanban-only display preferences. These do not change graph task labels or
  // the order of the underlying status definitions.
  kanbanCardTitleSource: NoteTaskTitleSource;
  kanbanShowProjectTasks: boolean;
  kanbanShowCardStatus: boolean;
  kanbanGroupByProject: boolean;
  kanbanOpenNoteOnDoubleClick: boolean;
  // Empty means use the configured task-status order.
  kanbanColumnOrder: string[];

  // Task editor (right sidebar) panel preferences.
  // Width in pixels of the resizable panel.
  editorPanelWidth: number;
  // Whether metadata sits above the body ("stacked"), beside it
  // ("side-by-side"), or adapts to the panel width ("auto").
  editorPanelLayout: "auto" | "stacked" | "side-by-side";
  // Font size (in pixels) of the markdown body editor.
  editorBodyFontSize: number;
  // When true, edits in the task editor panel are written to disk
  // automatically (debounced). When false, an explicit Save is required.
  editorAutosave: boolean;

  // Tag color settings
  tagColorPalette: TagColorPalette;

  // User-configurable task statuses (id, label, color, checkbox char,
  // frontmatter values). Replaces the previously hard-coded status set.
  taskStatuses: TaskStatusConfig[];
  // User-configurable fallback priorities for TaskNotes note tasks.
  // Used as a fallback when the TaskNotes type schema is disabled/unavailable.
  taskPriorities: TaskPriorityConfig[];
  // Task Map color overrides for schema-backed TaskNotes priorities. The
  // TaskNotes type schema stores values, but not colors.
  taskPriorityColorOverrides: Record<string, string>;
  // When enabled, TaskNotes note priority values are read from the vault's
  // task type definition file instead of this plugin's fallback data.
  useTaskNotesTypeSchema: boolean;
  taskNotesTypeSchemaPath: string;
  taskOrganizerRenameProjectFolders: boolean;
  taskOrganizerRenameTaskFolders: boolean;
  taskOrganizerUseAiFolderNames: boolean;
  taskOrganizerAiProvider: TaskOrganizerAiProvider;
  taskOrganizerAiModel: string;
  taskOrganizerAiApiKey: string;
  taskOrganizerOrphans: TaskOrganizerOrphans;
  taskOrganizerExcludedFolders: string;
  // Status ids that are visible by default when the map is opened. An empty
  // list means "show all statuses".
  defaultStatusFilter: string[];

  // Language setting
  language: Language;

  // Filter presets
  filterPresets: FilterPreset[];
}

export const DEFAULT_VISIBLE_ATTACHMENT_KINDS: TaskAttachmentKind[] = [
  "markdown",
  "pdf",
  "file",
];

export const DEFAULT_SETTINGS: TasksMapSettings = {
  autoRefresh: true,
  showPriorities: true,
  priorityAccentPosition: "top",
  showTags: true,
  showStatusCounts: true,
  visibleAttachmentKinds: [...DEFAULT_VISIBLE_ATTACHMENT_KINDS],
  nodeDensity: "minimal",

  layoutMode: "graph",
  layoutDirection: "Horizontal",
  edgeStyle: "Bezier",
  smoothStepRadius: 10,
  linkingStyle: "csv",

  debugVisualization: false,

  // Note-based task detection defaults (backward-compatible: #task tag)
  noteTaskPropertyName: "tags",
  noteTaskPropertyValue: "task",
  noteTaskTitleSource: "filename",
  noteTaskTitleProperty: "title",
  noteTaskDatePrefixEnabled: false,
  noteTaskCreatedDateProperty: "dateCreated",
  quickCommentsPropertyName: DEFAULT_QUICK_COMMENTS_PROPERTY_NAME,
  noteDependencyProperty: "blockedBy",
  branchProperties: { ...DEFAULT_BRANCH_PROPERTIES },
  foldToBranches: true,
  animateFolding: true,
  noteContextStyle: "map",
  catchUpWidth: "normal",
  catchUpZoom: 1,
  showNoteCards: false,
  noteCardMaxLines: 10,
  noteCardFontSize: 11,
  noteCardWidth: 240,
  taskCardWidth: 280,
  showTaskGroups: true,
  taskGroupArrangement: "rows",
  taskGroupOrder: [],

  // Left sidebar width default
  sidebarWidth: 220,

  // Kanban overlay default
  kanbanPanelHeight: 360,
  kanbanCardTitleSource: "frontmatter",
  kanbanShowProjectTasks: false,
  kanbanShowCardStatus: false,
  kanbanGroupByProject: true,
  kanbanOpenNoteOnDoubleClick: true,
  kanbanColumnOrder: [],

  // Task editor panel defaults
  editorPanelWidth: 340,
  editorPanelLayout: "auto",
  editorBodyFontSize: 14,
  editorAutosave: true,

  // Tag color defaults
  tagColorPalette: "rainbow",

  // Task status defaults (mirrors the legacy hard-coded status set)
  taskStatuses: cloneDefaultStatuses(),
  taskPriorities: cloneDefaultPriorities(),
  taskPriorityColorOverrides: {},
  useTaskNotesTypeSchema: true,
  taskNotesTypeSchemaPath: DEFAULT_TASKNOTES_TYPE_SCHEMA_PATH,
  taskOrganizerRenameProjectFolders: false,
  taskOrganizerRenameTaskFolders: true,
  taskOrganizerUseAiFolderNames: false,
  taskOrganizerAiProvider: "openai",
  taskOrganizerAiModel: "",
  taskOrganizerAiApiKey: "",
  taskOrganizerOrphans: "skip",
  taskOrganizerExcludedFolders: "Templates",
  defaultStatusFilter: [],

  // Language default
  language: "en",

  // Filter presets default
  filterPresets: [],
};
