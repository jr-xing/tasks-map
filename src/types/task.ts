import { Node, Edge } from "reactflow";
import type { BranchSummary, TaskLevel } from "../lib/branch-model";
import type { NoteCardData } from "../lib/note-cards";
import { BaseTask } from "./base-task";
import type { TaskAttachment, TaskAttachmentKind } from "./base-task";
import { TagColorPalette } from "../lib/tag-color-manager";
import { TaskPriorityConfig } from "../lib/priority-config";
import { NodeDensity, PriorityAccentPosition } from "./settings";
import type { VaultWriteTracker } from "../lib/vault-watcher";

// Status is a configured status `id` (see src/lib/status-config.ts). It is a
// plain string because the available statuses are user-configurable.
export type TaskStatus = string;
export type TaskType = "dataview" | "note";

export interface RawTask {
  status: string;
  text: string;
  link: { path: string };
}

// Re-export BaseTask for convenience
export { BaseTask };
export type { TaskAttachment };

export interface TaskNodeData {
  task: BaseTask;
  layoutDirection?: "Horizontal" | "Vertical";
  showPriorities?: boolean;
  priorityAccentPosition?: PriorityAccentPosition;
  nodeDensity?: NodeDensity;
  showTags?: boolean;
  debugVisualization?: boolean;
  groupByProject?: boolean;
  tagColorPalette?: TagColorPalette;
  visibleAttachmentKinds?: TaskAttachmentKind[];
  priorityOptions?: TaskPriorityConfig[];
  hasVisibleChildren?: boolean;
  childrenCollapsed?: boolean;
  foldedChildrenCount?: number;
  // eslint-disable-next-line no-unused-vars -- prop callback parameter convention
  onToggleChildren?: (taskId: string) => void;
  // eslint-disable-next-line no-unused-vars -- callback parameter convention
  onDeleteTask?: (taskId: string) => void;
  /** Called after an external editor (e.g. TaskNotes modal) saves changes. */
  onTaskChanged?: () => void;
  /** Open the in-app task editor panel for the given task file path. */
  // eslint-disable-next-line no-unused-vars -- callback parameter convention
  onEditTask?: (taskPath: string) => void;
  quickCommentsPropertyName?: string;
  // eslint-disable-next-line no-unused-vars -- callback parameter convention
  onQuickCommentsChanged?: (taskId: string, value: string) => void;
  // eslint-disable-next-line no-unused-vars -- callback parameter convention
  onTaskStatusChange?: (taskId: string, status: TaskStatus) => void;
  // eslint-disable-next-line no-unused-vars -- prop callback parameter convention
  onTaskPriorityChange?: (taskId: string, priority: string) => void;
  // eslint-disable-next-line no-unused-vars -- prop callback parameter convention
  onTaskStarredChange?: (taskId: string, starred: boolean) => void;
  trackVaultWrite?: VaultWriteTracker;
  /** How the card reads on the map: project, group, branch or task. */
  level?: TaskLevel;
  /** Counts and next step shown on project, group and branch cards. */
  branchSummary?: BranchSummary;
  /** This task is the next step its branch names. */
  isNextStep?: boolean;
  /** Roadmap and latest log entry shown with the card in focus views. */
  noteCard?: NoteCardData;
  /** Minimal task row width, in px, when not the default. */
  minimalWidth?: number;
}

export interface TaskNodeFoldingOptions {
  taskIdsWithVisibleChildren: ReadonlySet<string>;
  collapsedTaskIds: ReadonlySet<string>;
  foldedDescendantCounts: ReadonlyMap<string, number>;
  // eslint-disable-next-line no-unused-vars -- callback parameter convention
  onToggleChildren: (taskId: string) => void;
}

export interface TaskEdgeData {
  hash: string;
  layoutDirection?: "Horizontal" | "Vertical";
  debugVisualization?: boolean;
  edgeStyle?: "Bezier" | "Straight" | "SmoothStep";
  smoothStepRadius?: number;
  /** A cross-branch blockedBy link, drawn dashed and not editable. */
  dependency?: boolean;
  /** Tooltip text for a dependency edge. */
  label?: string;
  /**
   * A shared note's link to a parent in another project or task group:
   * drawn faint and left out of the layout, so it does not pull the
   * projects together.
   */
  crossGroup?: boolean;
}

export type TaskNode = Node<TaskNodeData, "task">;
export type TaskEdge = Edge<TaskEdgeData>;
