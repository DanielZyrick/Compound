"use client";

import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { matchPages } from "@/lib/search/pages";
import { MIN_DB_QUERY, normalizeQuery, orderGroups, type SearchResult } from "@/lib/search/results";

// Search (Ctrl+K or ⌘K anywhere, or the Search button): one box that finds pages,
// quick actions and the user's own habits, goals, tracks, lessons, notes and
// contacts. Pages match on the device at once; the rest comes from /api/search.
//
// It's a native <dialog> opened with showModal(): the browser keeps focus inside,
// makes the page behind it inert, closes it on Escape and puts focus back on what
// had it. The input is an ARIA combobox: arrow keys move through the results
// (aria-activedescendant), Enter opens one.

const OpenSearch = createContext<() => void>(() => {});

/** Wraps the signed-in app: holds the one search box and listens for Ctrl+K. */
export function SearchProvider({ children }: { children: React.ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [isOpen, setIsOpen] = useState(false);

  const open = useCallback(() => {
    const box = dialog.current;
    if (!box || box.open) return;
    box.showModal();
    setIsOpen(true);
    input.current?.select();
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (dialog.current?.open) dialog.current.close();
        else open();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  return (
    <OpenSearch.Provider value={open}>
      {children}
      <dialog
        ref={dialog}
        aria-label="Search"
        onClose={() => setIsOpen(false)}
        // A click on the dimmed backdrop lands on the dialog itself: close.
        onClick={(event) => event.target === dialog.current && dialog.current.close()}
        className="mx-auto mt-[10vh] w-[min(36rem,calc(100%-2rem))] max-w-none rounded-xl border bg-popover p-0 text-popover-foreground shadow-lg backdrop:bg-foreground/30"
      >
        <SearchBox input={input} isOpen={isOpen} onDone={() => dialog.current?.close()} />
      </dialog>
    </OpenSearch.Provider>
  );
}

interface Fetched {
  query: string;
  results: SearchResult[];
  failed: boolean;
}

function SearchBox({
  input,
  isOpen,
  onDone,
}: {
  input: React.RefObject<HTMLInputElement | null>;
  isOpen: boolean;
  onDone: () => void;
}) {
  const router = useRouter();
  const id = useId();
  const [text, setText] = useState("");
  const [active, setActive] = useState(0);
  const [fetched, setFetched] = useState<Fetched>({ query: "", results: [], failed: false });
  const query = normalizeQuery(text);
  const searchesDb = query.length >= MIN_DB_QUERY;

  // Ask the server a moment after typing stops; a newer search cancels an older one.
  useEffect(() => {
    if (!isOpen || !searchesDb) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/search?q=${encodeURIComponent(query)}`, { signal: controller.signal });
        if (!response.ok) throw new Error(`Search failed: ${response.status}`);
        const body: { results: SearchResult[] } = await response.json();
        setFetched({ query, results: body.results, failed: false });
      } catch {
        if (!controller.signal.aborted) setFetched({ query, results: [], failed: true });
      }
    }, 150);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [isOpen, query, searchesDb]);

  // Only results for what's in the box now; older ones would be misleading.
  const current = searchesDb && fetched.query === query;
  const loading = searchesDb && !current;
  const groups = useMemo(
    () => orderGroups(query, [...matchPages(query), ...(current ? fetched.results : [])]),
    [query, current, fetched.results],
  );
  const options = groups.flatMap((group) => group.results);
  const selected = Math.min(active, Math.max(options.length - 1, 0));
  const optionId = (index: number) => `${id}-option-${index}`;
  const activeId = optionId(selected);

  // Keep the highlighted result in view as the arrow keys move it.
  useEffect(() => {
    document.getElementById(activeId)?.scrollIntoView({ block: "nearest" });
  }, [activeId]);

  function choose(result: SearchResult) {
    onDone();
    router.push(result.href);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (options.length === 0) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((selected + step + options.length) % options.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      choose(options[selected]);
    }
  }

  let status = "";
  if (current && fetched.failed) status = "Couldn't search your things just now. Pages still work.";
  else if (query && options.length === 0 && !loading) status = `Nothing matches “${query}”.`;
  else if (query && !loading) status = `${options.length} ${options.length === 1 ? "result" : "results"}.`;

  return (
    <div>
      <div className="flex items-center gap-2 border-b px-3">
        <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <input
          ref={input}
          role="combobox"
          aria-label="Search Compound"
          aria-expanded={options.length > 0}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={options.length > 0 ? activeId : undefined}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
          placeholder="Search habits, goals, notes, contacts…"
          autoComplete="off"
          spellCheck={false}
          className="h-12 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground md:text-sm"
        />
        <kbd className="hidden rounded border px-1.5 py-0.5 text-xs text-muted-foreground sm:block">Esc</kbd>
      </div>

      <div className="max-h-[60vh] overflow-y-auto p-2">
        <ul id={`${id}-list`} role="listbox" aria-label="Results">
          {groups.map((group) => (
            <li key={group.kind} role="presentation">
              <div id={`${id}-${group.kind}`} role="presentation" className="px-2 pt-2 pb-1 text-xs font-medium text-muted-foreground">
                {query ? group.label : "Suggestions"}
              </div>
              <ul role="group" aria-labelledby={`${id}-${group.kind}`}>
                {group.results.map((result) => {
                  const mine = options.indexOf(result);
                  return (
                    <li
                      key={`${result.kind}-${result.id}`}
                      id={optionId(mine)}
                      role="option"
                      aria-selected={mine === selected}
                      onClick={() => choose(result)}
                      onMouseMove={() => mine !== selected && setActive(mine)}
                      className={cn(
                        "flex cursor-pointer items-baseline justify-between gap-3 rounded-md px-2 py-2 text-sm",
                        mine === selected && "bg-accent text-accent-foreground",
                      )}
                    >
                      <span className="truncate">{result.title}</span>
                      {result.detail && <span className="shrink-0 truncate text-xs text-muted-foreground">{result.detail}</span>}
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ul>
        <p role="status" className={cn("px-2 text-sm text-muted-foreground", status && options.length === 0 && "py-6 text-center")}>
          {options.length === 0 || (current && fetched.failed) ? status : <span className="sr-only">{status}</span>}
        </p>
      </div>
    </div>
  );
}

/** "⌘K" on a Mac, "Ctrl K" elsewhere (and before the page knows). */
function useShortcutLabel() {
  return useSyncExternalStore(
    () => () => {},
    () => (/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘K" : "Ctrl K"),
    () => "Ctrl K",
  );
}

/** The sidebar's Search button, with its shortcut. */
export function SidebarSearchButton() {
  const open = useContext(OpenSearch);
  const shortcut = useShortcutLabel();
  return (
    <button
      type="button"
      onClick={open}
      aria-keyshortcuts="Control+K Meta+K"
      className="flex w-full items-center gap-2.5 rounded-lg border bg-background px-2.5 py-2 text-sm text-muted-foreground hover:bg-accent hover:text-accent-foreground"
    >
      <Search className="size-4" aria-hidden />
      Search
      <kbd className="ml-auto text-xs" aria-hidden>
        {shortcut}
      </kbd>
    </button>
  );
}

/** The phone header's Search button: an icon. */
export function MobileSearchButton() {
  const open = useContext(OpenSearch);
  return (
    <button
      type="button"
      onClick={open}
      aria-label="Search"
      className="flex size-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-accent-foreground"
    >
      <Search className="size-5" aria-hidden />
    </button>
  );
}
