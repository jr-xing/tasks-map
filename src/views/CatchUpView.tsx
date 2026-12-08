import React from "react";
import {
  Component,
  HoverParent,
  HoverPopover,
  ItemView,
  Keymap,
  MarkdownRenderer,
  PaneType,
  TFile,
  WorkspaceLeaf,
} from "obsidian";
import type { ViewStateResult } from "obsidian";
import { createRoot, Root } from "react-dom/client";
import CatchUpPanel, {
  CatchUpActions,
  CatchUpCardData,
  CatchUpPanelProps,
} from "src/components/catch-up-panel";
import {
  anchoredElementTop,
  buildCatchUpChain,
  clampZoom,
  zoomFromWheel,
  NoteSections,
  parseNoteSections,
  sortByLatestEntry,
} from "src/lib/catch-up";
import { getNoteContextTitle } from "src/lib/note-context";
import { getNoteTasks, getTodayDate } from "src/lib/utils";
import { CatchUpWidth } from "src/types/settings";
import { BaseTask } from "src/types/task";
import type TasksMapPlugin from "../main";
import { t } from "../i18n";

export const CATCH_UP_VIEW_TYPE = "tasks-map-catch-up";

const EMPTY_SECTIONS: NoteSections = { roadmap: null, log: [] };

interface CatchUpViewState {
  taskId: string | null;
  viaParentId: string | null;
}

/**
 * A main-area tab that stacks a task's project, parents and the task
 * itself, each with its roadmap and log entries, then the task's subtasks.
 */
export default class CatchUpView extends ItemView implements HoverParent {
  hoverPopover: HoverPopover | null = null;
  private plugin: TasksMapPlugin;
  private root: Root | null = null;
  private state: CatchUpViewState = { taskId: null, viaParentId: null };
  private shownPaths = new Set<string>();
  private refreshTimer: number | null = null;
  private renderToken = 0;
  private title: string | null = null;
  private actions: CatchUpActions;
  /** What the panel shows, kept so zooming re-renders without re-reading. */
  private panelData: Omit<
    CatchUpPanelProps,
    "width" | "onWidthChange" | "zoom" | "onZoomChange"
  > | null = null;
  private zoom = 1;
  private zoomSaveTimer: number | null = null;
  /** Element to hold in place after a zoom, and where its top belongs. */
  private pendingAnchor: { el: HTMLElement; top: number } | null = null;

  private handleZoomApplied = (): void => {
    const anchor = this.pendingAnchor;
    this.pendingAnchor = null;
    if (!anchor?.el.isConnected) return;
    const scroller = this.containerEl.children[1] as HTMLElement;
    const actual =
      anchor.el.getBoundingClientRect().top -
      scroller.getBoundingClientRect().top;
    scroller.scrollTop += actual - anchor.top;
  };

  constructor(leaf: WorkspaceLeaf, plugin: TasksMapPlugin) {
    super(leaf);
    this.plugin = plugin;
    this.actions = {
      focus: (task) => this.show(task.id),
      followParent: (parent) =>
        this.show(this.state.taskId ?? parent.id, parent.id),
      openNote: (task, line, event) =>
        void this.openNote(task, line, Keymap.isModEvent(event.nativeEvent)),
      hover: (task, event, el) => {
        this.app.workspace.trigger("hover-link", {
          event: event.nativeEvent,
          source: this.plugin.manifest.id,
          hoverParent: this,
          targetEl: el,
          linktext: task.link,
          sourcePath: "",
        });
      },
      renderMarkdown: (el, markdown, sourcePath) =>
        this.renderMarkdown(el, markdown, sourcePath),
    };
  }

  getViewType() {
    return CATCH_UP_VIEW_TYPE;
  }

  getIcon() {
    return "history";
  }

  getDisplayText() {
    return this.title
      ? t("catch_up.tab_title", { title: this.title })
      : t("catch_up.view_name");
  }

  getState(): Record<string, unknown> {
    return { ...super.getState(), ...this.state };
  }

  async setState(state: unknown, result: ViewStateResult): Promise<void> {
    const raw = (state ?? {}) as Record<string, unknown>;
    this.state = {
      taskId: typeof raw.taskId === "string" ? raw.taskId : null,
      viaParentId: typeof raw.viaParentId === "string" ? raw.viaParentId : null,
    };
    await super.setState(state, result);
    void this.refresh();
  }

  /** Show `taskId`, optionally through another of its parents. */
  show(taskId: string, viaParentId: string | null = null): void {
    this.state = { taskId, viaParentId };
    this.app.workspace.requestSaveLayout();
    void this.refresh();
  }

  /** Column width is a plugin setting, so every catch-up tab follows it. */
  private setWidth = (width: CatchUpWidth): void => {
    void this.plugin.updateSettings({ catchUpWidth: width });
  };

  /**
   * Zoom is a plugin setting like the width. The tab follows the slider and
   * Ctrl+scroll at once; the setting is saved once the zooming stops.
   */
  private setZoom = (
    value: number,
    pointer: { clientX: number; clientY: number } | null = null
  ): void => {
    const next = clampZoom(value);
    const previous = this.zoom;
    if (next === previous) return;
    this.zoom = next;
    const scroller = this.containerEl.children[1] as HTMLElement;
    const box = scroller.getBoundingClientRect();
    const toolbar = scroller.querySelector(".tasks-map-catch-up-toolbar");
    const toolbarBottom = toolbar?.getBoundingClientRect().bottom ?? box.top;
    // Keep the column (or card) under the pointer in place; for the slider,
    // the one at the top of the view. Columns re-wrap when the zoom
    // changes, so an element is a steadier anchor than a scroll ratio.
    const x = pointer?.clientX ?? box.left + box.width / 2;
    const y = Math.max(pointer?.clientY ?? 0, toolbarBottom + 8);
    const anchor = scroller.ownerDocument
      .elementFromPoint(x, y)
      ?.closest<HTMLElement>(
        ".tasks-map-catch-up-col, .tasks-map-catch-up-card-head, .tasks-map-catch-up-card"
      );
    const pointerTop = y - box.top;
    const anchorTop = anchor
      ? anchor.getBoundingClientRect().top - box.top
      : null;

    // The panel calls back once the zoom and column fit are applied, before
    // the screen repaints; the scroll is corrected there.
    this.pendingAnchor =
      anchor && anchorTop !== null
        ? {
            el: anchor,
            top: anchoredElementTop(pointerTop, anchorTop, previous, next),
          }
        : null;
    this.renderPanel();

    if (this.zoomSaveTimer !== null) window.clearTimeout(this.zoomSaveTimer);
    this.zoomSaveTimer = window.setTimeout(() => {
      this.zoomSaveTimer = null;
      void this.plugin.updateSettings({ catchUpZoom: this.zoom });
    }, 500);
  };

  private handleWheel(event: WheelEvent): void {
    if (!(event.ctrlKey || event.metaKey)) return;
    event.preventDefault();
    this.setZoom(zoomFromWheel(this.zoom, event.deltaY), event);
  }

  async onOpen() {
    this.containerEl.children[1].addClass("tasks-map-catch-up-view");
    this.root = createRoot(this.containerEl.children[1]);
    this.zoom = clampZoom(this.plugin.settings.catchUpZoom);
    // Not passive: Ctrl+scroll must not also scroll (or zoom the app).
    this.registerDomEvent(
      this.containerEl.children[1] as HTMLElement,
      "wheel",
      (event) => this.handleWheel(event),
      { passive: false }
    );
    const { metadataCache, vault } = this.app;
    this.registerEvent(
      metadataCache.on("changed", (file) => {
        if (this.shownPaths.has(file.path)) this.scheduleRefresh();
      })
    );
    // New, renamed or deleted subtasks change the chain itself.
    this.registerEvent(
      metadataCache.on("resolved", () => this.scheduleRefresh())
    );
    this.registerEvent(vault.on("rename", () => this.scheduleRefresh()));
    this.registerEvent(vault.on("delete", () => this.scheduleRefresh()));
    const onSettingsChanged = () => void this.refresh();
    window.addEventListener("tasks-map:settings-changed", onSettingsChanged);
    this.register(() =>
      window.removeEventListener(
        "tasks-map:settings-changed",
        onSettingsChanged
      )
    );
    this.registerDomEvent(this.containerEl, "click", (event) =>
      this.handleLinkClick(event)
    );
    this.registerDomEvent(this.containerEl, "mouseover", (event) =>
      this.handleLinkHover(event)
    );
    void this.refresh();
  }

  async onClose() {
    if (this.refreshTimer !== null) window.clearTimeout(this.refreshTimer);
    if (this.zoomSaveTimer !== null) {
      window.clearTimeout(this.zoomSaveTimer);
      this.zoomSaveTimer = null;
      void this.plugin.updateSettings({ catchUpZoom: this.zoom });
    }
    this.root?.unmount();
    this.root = null;
  }

  private scheduleRefresh(): void {
    if (this.refreshTimer !== null) window.clearTimeout(this.refreshTimer);
    this.refreshTimer = window.setTimeout(() => {
      this.refreshTimer = null;
      void this.refresh();
    }, 300);
  }

  private async refresh(): Promise<void> {
    if (!this.root) return;
    const token = ++this.renderToken;
    const { taskId, viaParentId } = this.state;
    const statuses = this.plugin.settings.taskStatuses;
    const tasks = taskId
      ? getNoteTasks(this.app, this.plugin.getNoteTaskSettings(), statuses)
      : [];
    const chain = taskId
      ? buildCatchUpChain(taskId, tasks, statuses, viaParentId)
      : null;
    // Another tab may have changed the zoom; a pending local change wins.
    if (this.zoomSaveTimer === null) {
      this.zoom = clampZoom(this.plugin.settings.catchUpZoom);
    }
    if (!chain) {
      this.panelData = null;
      this.shownPaths.clear();
      this.setTitle(null);
      this.root.render(
        <div className="tasks-map-catch-up-placeholder">
          {t(taskId ? "catch_up.task_missing" : "catch_up.no_task")}
        </div>
      );
      return;
    }

    const notes = [...chain.path, ...chain.children];
    const sections = new Map<string, NoteSections>();
    await Promise.all(
      notes.map(async (task) => {
        sections.set(task.id, await this.readSections(task));
      })
    );
    if (token !== this.renderToken || !this.root) return;

    this.shownPaths = new Set(notes.map((task) => task.link || task.id));
    const focused = chain.path[chain.path.length - 1];
    this.setTitle(getNoteContextTitle(focused));
    const card = (
      task: BaseTask,
      role: CatchUpCardData["role"]
    ): CatchUpCardData => ({
      task,
      role,
      sections: sections.get(task.id) ?? EMPTY_SECTIONS,
    });
    const path = chain.path.map((task, index) =>
      card(
        task,
        task === focused ? "focused" : index === 0 ? "project" : "parent"
      )
    );
    const subtasks = sortByLatestEntry(
      chain.children,
      (task) => sections.get(task.id)?.log[0]?.date ?? null
    ).map((task) => card(task, "subtask"));

    this.panelData = {
      path,
      subtasks,
      otherParents: chain.otherParents,
      statuses,
      today: getTodayDate(),
      titleOf: getNoteContextTitle,
      actions: this.actions,
    };
    this.renderPanel();
  }

  private renderPanel(): void {
    if (!this.root || !this.panelData) return;
    this.root.render(
      <CatchUpPanel
        {...this.panelData}
        width={this.plugin.settings.catchUpWidth}
        onWidthChange={this.setWidth}
        zoom={this.zoom}
        onZoomChange={this.setZoom}
        onZoomApplied={this.handleZoomApplied}
      />
    );
  }

  private setTitle(title: string | null): void {
    if (title === this.title) return;
    this.title = title;
    // The tab reads getDisplayText on header updates; the view's own
    // header title is set once on open, so refresh it here too.
    (this.leaf as unknown as { updateHeader?: () => void }).updateHeader?.();
    this.containerEl
      .querySelector(".view-header-title")
      ?.setText(this.getDisplayText());
  }

  private async readSections(task: BaseTask): Promise<NoteSections> {
    const file = this.app.vault.getFileByPath(task.link || task.id);
    if (!file) return EMPTY_SECTIONS;
    try {
      return parseNoteSections(await this.app.vault.cachedRead(file));
    } catch {
      return EMPTY_SECTIONS;
    }
  }

  private renderMarkdown(
    el: HTMLElement,
    markdown: string,
    sourcePath: string
  ): () => void {
    el.empty();
    const component = new Component();
    component.load();
    void (async () => {
      await MarkdownRenderer.render(
        this.app,
        markdown,
        el,
        sourcePath,
        component
      );
      // The tab is for reading: ticking a box here would not save it.
      el.querySelectorAll<HTMLInputElement>("input[type=checkbox]").forEach(
        (box) => {
          box.disabled = true;
        }
      );
    })();
    return () => component.unload();
  }

  /**
   * Open the note in another tab (or where the modifier keys say), scrolled
   * to `line` when given. The catch-up tab itself stays open.
   */
  private async openNote(
    task: BaseTask,
    line: number | null,
    target: PaneType | boolean
  ): Promise<void> {
    const file = this.app.vault.getFileByPath(task.link || task.id);
    if (!(file instanceof TFile)) return;
    const leaf = this.app.workspace.getLeaf(
      typeof target === "string" ? target : "tab"
    );
    await leaf.openFile(file, {
      active: true,
      eState: line ? { line: line - 1 } : undefined,
    });
  }

  private sourcePathOf(target: HTMLElement): string {
    return (
      target.closest<HTMLElement>("[data-source-path]")?.dataset.sourcePath ??
      ""
    );
  }

  /** Rendered wikilinks open in another tab, keeping this one in place. */
  private handleLinkClick(event: MouseEvent): void {
    const target = event.target as HTMLElement | null;
    const link = target?.closest<HTMLAnchorElement>("a.internal-link");
    if (!link) return;
    event.preventDefault();
    const href = link.dataset.href ?? link.getAttribute("href") ?? "";
    if (!href) return;
    const paneType = Keymap.isModEvent(event);
    void this.app.workspace.openLinkText(
      href,
      this.sourcePathOf(link),
      typeof paneType === "string" ? paneType : "tab"
    );
  }

  private handleLinkHover(event: MouseEvent): void {
    const target = event.target as HTMLElement | null;
    const link = target?.closest<HTMLAnchorElement>("a.internal-link");
    if (!link) return;
    const href = link.dataset.href ?? link.getAttribute("href") ?? "";
    if (!href) return;
    this.app.workspace.trigger("hover-link", {
      event,
      source: this.plugin.manifest.id,
      hoverParent: this,
      targetEl: link,
      linktext: href,
      sourcePath: this.sourcePathOf(link),
    });
  }
}
