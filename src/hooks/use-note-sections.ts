import { useEffect, useMemo, useRef, useState } from "react";
import { App } from "obsidian";
import { NoteSections, parseNoteSections } from "src/lib/catch-up";

const EMPTY: ReadonlyMap<string, NoteSections> = new Map();

interface CachedSections {
  mtime: number;
  sections: NoteSections;
}

function sameSections(
  left: ReadonlyMap<string, NoteSections>,
  right: ReadonlyMap<string, NoteSections>
): boolean {
  if (left.size !== right.size) return false;
  for (const [path, sections] of right) {
    if (left.get(path) !== sections) return false;
  }
  return true;
}

/**
 * The roadmap and log of each note in `paths`, read once per file version.
 * Notes are re-read when they change. The map keeps its identity while
 * nothing changes, so callers can depend on it without re-rendering.
 */
export function useNoteSections(
  app: App,
  paths: readonly string[]
): ReadonlyMap<string, NoteSections> {
  const key = useMemo(() => [...new Set(paths)].sort().join("\n"), [paths]);
  const [sections, setSections] =
    useState<ReadonlyMap<string, NoteSections>>(EMPTY);
  const [version, setVersion] = useState(0);
  const cacheRef = useRef(new Map<string, CachedSections>());

  useEffect(() => {
    if (!key) return;
    const watched = new Set(key.split("\n"));
    const ref = app.metadataCache.on("changed", (file) => {
      if (watched.has(file.path)) setVersion((value) => value + 1);
    });
    return () => app.metadataCache.offref(ref);
  }, [app, key]);

  useEffect(() => {
    // With no paths the hook returns EMPTY; the last result waits unused.
    if (!key) return;
    let cancelled = false;
    const cache = cacheRef.current;
    const load = async () => {
      const next = new Map<string, NoteSections>();
      await Promise.all(
        key.split("\n").map(async (path) => {
          const file = app.vault.getFileByPath(path);
          if (!file) return;
          const cached = cache.get(path);
          if (cached && cached.mtime === file.stat.mtime) {
            next.set(path, cached.sections);
            return;
          }
          try {
            const read = parseNoteSections(await app.vault.cachedRead(file));
            cache.set(path, { mtime: file.stat.mtime, sections: read });
            next.set(path, read);
          } catch {
            cache.delete(path);
          }
        })
      );
      if (cancelled) return;
      setSections((previous) =>
        sameSections(previous, next) ? previous : next
      );
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [app, key, version]);

  return key ? sections : EMPTY;
}
