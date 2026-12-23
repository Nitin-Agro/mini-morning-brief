"use client";

import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpToLine,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Eraser,
  Filter,
  Loader2,
  Plus,
  Redo2,
  Trash2,
  Undo2,
  Upload,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/button";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { COLUMNS, emptyRow, newRowId, parseClipboard, sheetToCsv, validateSheet, type RowProblem, type SheetRow } from "@/lib/csv-sheet";
import { cn } from "@/lib/utils";

const ROW_H = 34;
const OVERSCAN = 8;
const HISTORY_LIMIT = 200;
const WIDTHS = ["7rem", "8.5rem", "11rem", "7.5rem", "5.5rem", "5.5rem", "5.5rem", "5.5rem", "7rem"];
const NUMERIC = new Set(["open", "high", "low", "close", "volume"]);
const GRID = { gridTemplateColumns: `3.5rem ${WIDTHS.join(" ")}` };

// ── Rows + undo history ────────────────────────────────────────────────────────

interface History {
  past: SheetRow[][];
  rows: SheetRow[];
  future: SheetRow[][];
}

type Action = { type: "apply"; rows: SheetRow[] } | { type: "undo" } | { type: "redo" };

function historyReducer(state: History, action: Action): History {
  switch (action.type) {
    case "apply":
      if (action.rows === state.rows) return state;
      return { past: [...state.past, state.rows].slice(-HISTORY_LIMIT), rows: action.rows, future: [] };
    case "undo": {
      const previous = state.past.at(-1);
      return previous ? { past: state.past.slice(0, -1), rows: previous, future: [state.rows, ...state.future] } : state;
    }
    case "redo": {
      const [next, ...rest] = state.future;
      return next ? { past: [...state.past, state.rows], rows: next, future: rest } : state;
    }
  }
}

interface Cell {
  row: number; // index into the visible rows
  col: number;
}

const isMac = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

function ToolButton({ label, shortcut, onClick, disabled, children }: { label: string; shortcut?: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger render={<Button variant="ghost" size="icon-sm" aria-label={label} onClick={onClick} disabled={disabled} />}>{children}</TooltipTrigger>
      <TooltipContent>
        {label}
        {shortcut && <span className="ml-2 opacity-60">{shortcut}</span>}
      </TooltipContent>
    </Tooltip>
  );
}

export function SheetEditor({
  fileName,
  initialRows,
  notices,
  importing,
  onImport,
}: {
  fileName: string;
  initialRows: SheetRow[];
  notices: string[];
  importing: boolean;
  onImport: (csv: string) => void;
}) {
  const [history, dispatch] = useReducer(historyReducer, { past: [], rows: initialRows, future: [] });
  const rows = history.rows;
  const problems = useMemo(() => validateSheet(rows), [rows]);
  const blankRows = useMemo(() => rows.filter((r) => r.cells.every((c) => c.trim() === "")).length, [rows]);
  const readyRows = rows.length - blankRows - problems.size;

  // "Problems only" keeps the rows that had problems when it was turned on, so a row
  // doesn't vanish the moment it is fixed.
  const [filterIds, setFilterIds] = useState<Set<number> | null>(null);
  const visible = useMemo(() => (filterIds ? rows.filter((r) => filterIds.has(r.id)) : rows), [rows, filterIds]);

  const [cursor, setActive] = useState<Cell>({ row: 0, col: 0 });
  // Clamped, so removing rows never leaves the active cell outside the sheet.
  const active = { row: Math.max(0, Math.min(cursor.row, visible.length - 1)), col: cursor.col };
  const [editing, setEditing] = useState<string | null>(null);
  // Where the edit is happening: in the cell itself, or in the formula bar above the grid.
  const [editingIn, setEditingIn] = useState<"cell" | "bar">("cell");
  const startEdit = (value: string, where: "cell" | "bar" = "cell") => {
    setEditingIn(where);
    setEditing(value);
  };
  const [selectedRows, setSelectedRows] = useState<Set<number>>(new Set());
  const anchorRow = useRef<number | null>(null);

  const scroller = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState({ top: 0, height: 600 });

  const activeRow = visible[active.row] as SheetRow | undefined;
  const activeProblems = activeRow ? problems.get(activeRow.id) : undefined;
  const dirty = history.past.length > 0;

  // ── Keep focus, scroll position and viewport in step ─────────────────────────

  const focusGrid = () => grid.current?.focus({ preventScroll: true });

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const update = () => setViewport({ top: el.scrollTop, height: el.clientHeight });
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const scrollToCell = useCallback((cell: Cell) => {
    const el = scroller.current;
    if (!el) return;
    const top = cell.row * ROW_H;
    const header = ROW_H;
    if (top < el.scrollTop) el.scrollTop = top;
    else if (top + ROW_H + header > el.scrollTop + el.clientHeight) el.scrollTop = top + ROW_H + header - el.clientHeight;
    requestAnimationFrame(() => {
      el.querySelector<HTMLElement>(`[data-cell="${cell.row}:${cell.col}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
    });
  }, []);

  const moveTo = useCallback(
    (cell: Cell, keepSelection = false) => {
      const next = { row: Math.max(0, Math.min(visible.length - 1, cell.row)), col: Math.max(0, Math.min(COLUMNS.length - 1, cell.col)) };
      setActive(next);
      if (!keepSelection) setSelectedRows(new Set());
      scrollToCell(next);
    },
    [visible.length, scrollToCell],
  );

  // ── Edits ────────────────────────────────────────────────────────────────────

  const apply = (next: SheetRow[]) => dispatch({ type: "apply", rows: next });

  const setCell = (rowId: number, col: number, value: string) => {
    const index = rows.findIndex((r) => r.id === rowId);
    if (index === -1 || rows[index].cells[col] === value) return;
    const next = rows.slice();
    const cells = rows[index].cells.slice();
    cells[col] = value;
    next[index] = { ...rows[index], cells };
    apply(next);
  };

  // Enter commits, then the input's blur fires too; the ref lets the second call see it is done.
  const committed = useRef(false);
  useEffect(() => {
    if (editing !== null) committed.current = false;
  }, [editing]);

  const commitEdit = (move?: Partial<Cell>) => {
    if (committed.current && !move) return;
    committed.current = true;
    if (editing !== null && activeRow) setCell(activeRow.id, active.col, editing.trim());
    setEditing(null);
    if (move) moveTo({ row: active.row + (move.row ?? 0), col: active.col + (move.col ?? 0) });
    focusGrid();
  };

  const targetRowIds = () => (selectedRows.size ? selectedRows : activeRow ? new Set([activeRow.id]) : new Set<number>());

  const insertRow = (where: "above" | "below") => {
    const row = emptyRow();
    const anchor = activeRow ? rows.findIndex((r) => r.id === activeRow.id) : rows.length - 1;
    const at = anchor === -1 ? rows.length : where === "above" ? anchor : anchor + 1;
    apply([...rows.slice(0, at), row, ...rows.slice(at)]);
    if (filterIds) setFilterIds(new Set(filterIds).add(row.id));
    const visibleAt = activeRow ? active.row + (where === "below" ? 1 : 0) : 0;
    requestAnimationFrame(() => moveTo({ row: visibleAt, col: 0 }));
    focusGrid();
  };

  const duplicateRows = () => {
    const ids = targetRowIds();
    const next: SheetRow[] = [];
    const added: number[] = [];
    for (const row of rows) {
      next.push(row);
      if (ids.has(row.id)) {
        const copy = { id: newRowId(), cells: row.cells.slice() };
        added.push(copy.id);
        next.push(copy);
      }
    }
    apply(next);
    if (filterIds) setFilterIds(new Set([...filterIds, ...added]));
    focusGrid();
  };

  const clearRows = () => {
    const ids = targetRowIds();
    apply(rows.map((r) => (ids.has(r.id) ? { ...r, cells: r.cells.map(() => "") } : r)));
    focusGrid();
  };

  const deleteRows = () => {
    const ids = targetRowIds();
    if (!ids.size) return;
    apply(rows.filter((r) => !ids.has(r.id)));
    setSelectedRows(new Set());
    focusGrid();
  };

  const undo = () => {
    setEditing(null);
    dispatch({ type: "undo" });
    focusGrid();
  };
  const redo = () => {
    setEditing(null);
    dispatch({ type: "redo" });
    focusGrid();
  };

  // ── Problems navigation ──────────────────────────────────────────────────────

  const problemIndexes = useMemo(() => visible.flatMap((r, i) => (problems.has(r.id) ? [i] : [])), [visible, problems]);

  const jumpToProblem = (direction: 1 | -1) => {
    if (!problemIndexes.length) return;
    const target =
      direction === 1
        ? (problemIndexes.find((i) => i > active.row) ?? problemIndexes[0])
        : (problemIndexes.findLast((i) => i < active.row) ?? problemIndexes.at(-1)!);
    const first = problems.get(visible[target].id)?.[0];
    moveTo({ row: target, col: first?.column ?? 0 });
    focusGrid();
  };

  const toggleFilter = () => {
    setFilterIds((current) => (current ? null : new Set(problems.keys())));
    setActive({ row: 0, col: active.col });
    setSelectedRows(new Set());
    if (scroller.current) scroller.current.scrollTop = 0;
    focusGrid();
  };

  // ── Keyboard, clipboard ──────────────────────────────────────────────────────

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (editing !== null || !visible.length) return;
    const mod = event.metaKey || event.ctrlKey;
    const key = event.key;
    const page = Math.max(1, Math.floor(viewport.height / ROW_H) - 2);

    if (mod && key.toLowerCase() === "z") {
      event.preventDefault();
      return event.shiftKey ? redo() : undo();
    }
    if (mod && key.toLowerCase() === "y") {
      event.preventDefault();
      return redo();
    }

    const moves: Record<string, Cell | undefined> = {
      ArrowUp: { row: mod ? 0 : active.row - 1, col: active.col },
      ArrowDown: { row: mod ? visible.length - 1 : active.row + 1, col: active.col },
      ArrowLeft: { row: active.row, col: mod ? 0 : active.col - 1 },
      ArrowRight: { row: active.row, col: mod ? COLUMNS.length - 1 : active.col + 1 },
      Tab: { row: active.row, col: active.col + (event.shiftKey ? -1 : 1) },
      Home: { row: mod ? 0 : active.row, col: 0 },
      End: { row: mod ? visible.length - 1 : active.row, col: COLUMNS.length - 1 },
      PageDown: { row: active.row + page, col: active.col },
      PageUp: { row: active.row - page, col: active.col },
    };
    const move = moves[key];
    if (move) {
      event.preventDefault();
      // Shift + up/down extends a row selection, like selecting rows in a spreadsheet.
      if (event.shiftKey && (key === "ArrowUp" || key === "ArrowDown")) {
        const from = anchorRow.current ?? active.row;
        anchorRow.current = from;
        const to = Math.max(0, Math.min(visible.length - 1, move.row));
        const [a, b] = from < to ? [from, to] : [to, from];
        setSelectedRows(new Set(visible.slice(a, b + 1).map((r) => r.id)));
        return moveTo(move, true);
      }
      anchorRow.current = null;
      return moveTo(move);
    }

    if (key === "Enter" || key === "F2") {
      event.preventDefault();
      if (key === "Enter" && event.shiftKey) return moveTo({ row: active.row - 1, col: active.col });
      return startEdit(activeRow?.cells[active.col] ?? "");
    }
    if (key === "Delete" || key === "Backspace") {
      event.preventDefault();
      if (selectedRows.size) return clearRows();
      if (activeRow) setCell(activeRow.id, active.col, "");
      return;
    }
    if (key === "Escape") return setSelectedRows(new Set());
    if (key.length === 1 && !mod && !event.altKey) {
      event.preventDefault();
      startEdit(key); // typing replaces the cell, as in a spreadsheet
    }
  };

  const onCopy = (event: ClipboardEvent<HTMLDivElement>) => {
    if (editing !== null) return;
    event.preventDefault();
    const text = selectedRows.size
      ? rows.filter((r) => selectedRows.has(r.id)).map((r) => r.cells.join("\t")).join("\n")
      : (activeRow?.cells[active.col] ?? "");
    event.clipboardData.setData("text/plain", text);
  };

  /** Pastes a block (from Excel, Sheets or this grid) at the active cell, adding rows as needed. */
  const onPaste = (event: ClipboardEvent<HTMLDivElement>) => {
    if (editing !== null) return;
    event.preventDefault();
    const block = parseClipboard(event.clipboardData.getData("text/plain"));
    if (!block.length) return;
    const start = activeRow ? rows.findIndex((r) => r.id === activeRow.id) : rows.length;
    const next = rows.slice();
    const added: number[] = [];
    block.forEach((values, offset) => {
      let index = start + offset;
      if (index >= next.length || (filterIds && offset > 0)) {
        const row = emptyRow();
        added.push(row.id);
        index = Math.min(index, next.length);
        next.splice(index, 0, row);
      }
      const cells = next[index].cells.slice();
      values.forEach((value, c) => {
        if (active.col + c < COLUMNS.length) cells[active.col + c] = value.trim();
      });
      next[index] = { ...next[index], cells };
    });
    apply(next);
    if (filterIds && added.length) setFilterIds(new Set([...filterIds, ...added]));
  };

  // ── Rendering ────────────────────────────────────────────────────────────────

  const first = Math.max(0, Math.floor(viewport.top / ROW_H) - OVERSCAN);
  const last = Math.min(visible.length, Math.ceil((viewport.top + viewport.height) / ROW_H) + OVERSCAN);
  const cellRef = `${String.fromCharCode(65 + active.col)}${activeRow ? rows.indexOf(activeRow) + 2 : ""}`;
  const cellProblem = activeProblems?.find((p) => p.column === active.col) ?? activeProblems?.find((p) => p.column === null);
  const targetCount = targetRowIds().size;
  const rowWord = targetCount > 1 ? `${targetCount} rows` : "row";
  const shortcut = (key: string) => `${isMac() ? "⌘" : "Ctrl+"}${key}`;

  const onRowHeaderClick = (index: number, id: number, event: React.MouseEvent) => {
    setEditing(null);
    if (event.shiftKey && anchorRow.current !== null) {
      const [a, b] = anchorRow.current < index ? [anchorRow.current, index] : [index, anchorRow.current];
      setSelectedRows(new Set(visible.slice(a, b + 1).map((r) => r.id)));
    } else if (event.metaKey || event.ctrlKey) {
      const next = new Set(selectedRows);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      setSelectedRows(next);
      anchorRow.current = index;
    } else {
      setSelectedRows(new Set([id]));
      anchorRow.current = index;
    }
    setActive({ row: index, col: active.col });
    focusGrid();
  };

  return (
    <div className="grid gap-3">
      {/* Actions first, above the sheet, so the next step is always in view. */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          {problems.size ? (
            <>
              <AlertTriangle className="size-4 shrink-0 text-caution" />
              {problems.size} {problems.size === 1 ? "row" : "rows"} with problems will be skipped. Fix them in the sheet to include them.
            </>
          ) : (
            <>
              <CheckCircle2 className="size-4 shrink-0 text-up" /> Every row is ready to import.
            </>
          )}
        </p>
        <div className="flex gap-2">
          <Button
            variant="outline"
            className="gap-2"
            onClick={() => {
              const url = URL.createObjectURL(new Blob([sheetToCsv(rows)], { type: "text/csv" }));
              const link = Object.assign(document.createElement("a"), { href: url, download: fileName });
              link.click();
              URL.revokeObjectURL(url);
            }}
          >
            <Download /> Download CSV
          </Button>
          <Button className="gap-2" disabled={importing || readyRows === 0} onClick={() => onImport(sheetToCsv(rows))}>
            {importing ? <Loader2 className="animate-spin" /> : <Upload />}
            Import {readyRows} {readyRows === 1 ? "row" : "rows"}
          </Button>
        </div>
      </div>

      {notices.map((notice) => (
        <p key={notice} className="flex items-start gap-2 rounded-lg bg-caution-soft px-3 py-2 text-sm text-caution-ink">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" /> {notice}
        </p>
      ))}

      <div className="overflow-hidden rounded-xl border bg-card shadow-xs">
        {/* Toolbar */}
        <div className="flex flex-wrap items-center gap-1 border-b px-2 py-1.5">
          <ToolButton label="Undo" shortcut={shortcut("Z")} onClick={undo} disabled={!history.past.length}>
            <Undo2 />
          </ToolButton>
          <ToolButton label="Redo" shortcut={shortcut("Y")} onClick={redo} disabled={!history.future.length}>
            <Redo2 />
          </ToolButton>
          <span className="mx-1 h-5 w-px bg-border" aria-hidden />
          <ToolButton label="Insert row below" onClick={() => insertRow("below")}>
            <Plus />
          </ToolButton>
          <ToolButton label="Duplicate row" onClick={duplicateRows} disabled={!activeRow}>
            <Copy />
          </ToolButton>
          <ToolButton label={`Delete ${rowWord}`} onClick={deleteRows} disabled={!activeRow}>
            <Trash2 />
          </ToolButton>
          <span className="mx-1 h-5 w-px bg-border" aria-hidden />
          <Button
            variant={filterIds ? "secondary" : "ghost"}
            size="sm"
            onClick={toggleFilter}
            disabled={!filterIds && problems.size === 0}
            aria-pressed={!!filterIds}
            className="gap-1.5"
          >
            <Filter /> Problems only
          </Button>
          <ToolButton label="Previous problem" onClick={() => jumpToProblem(-1)} disabled={!problemIndexes.length}>
            <ChevronUp />
          </ToolButton>
          <ToolButton label="Next problem" onClick={() => jumpToProblem(1)} disabled={!problemIndexes.length}>
            <ChevronDown />
          </ToolButton>
          <span className={cn("ml-1 rounded-full px-2 py-0.5 text-xs font-medium tabular", problems.size ? "bg-critical-soft text-critical" : "bg-up-soft text-up")}>
            {problems.size ? `${problems.size} ${problems.size === 1 ? "problem" : "problems"}` : "No problems"}
          </span>
        </div>

        {/* Formula bar: the active cell, editable, with its problem underneath */}
        <div className="grid gap-1 border-b px-2 py-1.5">
          <div className="flex items-center gap-2">
            <span className="w-14 shrink-0 rounded-md bg-muted px-2 py-1 text-center text-xs font-medium tabular">{cellRef}</span>
            <span className="w-16 shrink-0 text-xs text-muted-foreground">{COLUMNS[active.col]}</span>
            <input
              aria-label={`Value of ${COLUMNS[active.col]}`}
              className="h-8 min-w-0 flex-1 rounded-md border bg-background px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
              value={editing ?? activeRow?.cells[active.col] ?? ""}
              disabled={!activeRow}
              onFocus={() => startEdit(editing ?? activeRow?.cells[active.col] ?? "", "bar")}
              onChange={(e) => setEditing(e.target.value)}
              onBlur={() => editing !== null && commitEdit()}
              onKeyDown={(e) => {
                if (e.key === "Enter") commitEdit({ row: 1 });
                if (e.key === "Escape") {
                  setEditing(null);
                  focusGrid();
                }
              }}
            />
          </div>
          <p className={cn("min-h-5 text-xs", cellProblem ? "text-critical" : "text-muted-foreground")} aria-live="polite">
            {cellProblem
              ? `Row ${cellRef.slice(1)}: ${cellProblem.message}`
              : activeProblems?.length
                ? `Row ${cellRef.slice(1)}: ${activeProblems.map((p) => p.message).join("; ")}`
                : activeRow
                  ? "No problems in this cell."
                  : ""}
          </p>
        </div>

        {/* Grid */}
        <ContextMenu>
          <ContextMenuTrigger
            render={
              <div
                ref={scroller}
                className="relative h-[min(62dvh,640px)] overflow-auto overscroll-contain select-none"
                onScroll={(e) => setViewport({ top: e.currentTarget.scrollTop, height: e.currentTarget.clientHeight })}
              />
            }
          >
            <div
              ref={grid}
              role="grid"
              aria-label={`${fileName} rows`}
              aria-rowcount={visible.length + 1}
              aria-colcount={COLUMNS.length}
              tabIndex={0}
              onKeyDown={onKeyDown}
              onCopy={onCopy}
              onPaste={onPaste}
              className="relative w-max min-w-full outline-none"
              style={{ height: (visible.length + 1) * ROW_H }}
            >
              <div role="row" className="sticky top-0 z-20 grid border-b bg-muted text-xs font-medium text-muted-foreground" style={{ ...GRID, height: ROW_H }}>
                <div className="sticky left-0 z-10 border-r bg-muted" />
                {COLUMNS.map((column, c) => (
                  <div
                    key={column}
                    role="columnheader"
                    className={cn("flex items-center border-r px-2", NUMERIC.has(column) && "justify-end", c === active.col && "bg-primary-soft text-primary")}
                  >
                    {column}
                  </div>
                ))}
              </div>

              <div style={{ transform: `translateY(${first * ROW_H}px)` }}>
                {visible.slice(first, last).map((row, offset) => {
                  const index = first + offset;
                  const rowProblems = problems.get(row.id);
                  const rowLevel = rowProblems?.some((p) => p.column === null);
                  const selected = selectedRows.has(row.id);
                  const fileLine = rows.indexOf(row) + 2;
                  return (
                    <div
                      key={row.id}
                      role="row"
                      aria-rowindex={index + 2}
                      className={cn("grid border-b text-sm", selected ? "bg-primary-soft/60" : rowLevel && "bg-critical-soft/50")}
                      style={{ ...GRID, height: ROW_H }}
                    >
                      <div
                        role="rowheader"
                        onMouseDown={(e) => !(e.button === 2 && selected) && onRowHeaderClick(index, row.id, e)}
                        className={cn(
                          "sticky left-0 z-10 flex cursor-pointer items-center justify-end gap-1 border-r px-2 text-xs tabular",
                          selected ? "bg-primary text-primary-foreground" : index === active.row ? "bg-primary-soft text-primary" : "bg-muted text-muted-foreground",
                        )}
                      >
                        {rowProblems && !selected && <span className="size-1.5 rounded-full bg-critical" aria-label="Has problems" />}
                        {fileLine}
                      </div>
                      {COLUMNS.map((column, c) => {
                        const isActive = index === active.row && c === active.col;
                        const problem = rowProblems?.find((p: RowProblem) => p.column === c);
                        const value = row.cells[c];
                        return (
                          <div
                            key={column}
                            role="gridcell"
                            aria-selected={isActive}
                            aria-invalid={!!problem || undefined}
                            data-cell={`${index}:${c}`}
                            title={problem?.message}
                            onMouseDown={(e) => {
                              if (isActive && editing !== null) return;
                              if (editing !== null) commitEdit();
                              anchorRow.current = null;
                              setSelectedRows(new Set());
                              setActive({ row: index, col: c });
                              if (e.button === 0) {
                                e.preventDefault();
                                focusGrid();
                              }
                            }}
                            onDoubleClick={() => startEdit(value)}
                            className={cn(
                              "relative flex scroll-mt-[34px] scroll-ml-14 items-center border-r px-2 whitespace-nowrap",
                              NUMERIC.has(column) && "justify-end tabular",
                              problem && "bg-critical-soft text-critical",
                              isActive && "z-[1] outline-2 -outline-offset-2 outline-primary",
                            )}
                          >
                            {problem && (
                              <span aria-hidden className="absolute top-0 right-0 size-0 border-t-[7px] border-l-[7px] border-t-critical border-l-transparent" />
                            )}
                            {isActive && editing !== null && editingIn === "cell" ? (
                              <input
                                autoFocus
                                aria-label={`Edit ${column}, row ${fileLine}`}
                                className={cn("absolute inset-0 bg-background px-2 text-sm text-foreground outline-2 -outline-offset-2 outline-primary", NUMERIC.has(column) && "text-right")}
                                value={editing}
                                onChange={(e) => setEditing(e.target.value)}
                                onBlur={() => commitEdit()}
                                onKeyDown={(e) => {
                                  e.stopPropagation();
                                  if (e.key === "Enter") {
                                    e.preventDefault();
                                    commitEdit({ row: e.shiftKey ? -1 : 1 });
                                  } else if (e.key === "Tab") {
                                    e.preventDefault();
                                    commitEdit({ col: e.shiftKey ? -1 : 1 });
                                  } else if (e.key === "Escape") {
                                    setEditing(null);
                                    focusGrid();
                                  }
                                }}
                              />
                            ) : (
                              <span className="truncate">{value || (problem ? "—" : "")}</span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>

              {visible.length === 0 && (
                <div className="absolute inset-x-0 top-[34px] flex flex-col items-center gap-3 py-16 text-center text-sm text-muted-foreground">
                  {filterIds ? "No rows with problems left." : "The sheet is empty."}
                  <Button variant="outline" size="sm" className="gap-1.5" onClick={() => (filterIds ? toggleFilter() : insertRow("below"))}>
                    {filterIds ? "Show all rows" : (
                      <>
                        <Plus /> Add a row
                      </>
                    )}
                  </Button>
                </div>
              )}
            </div>
          </ContextMenuTrigger>
          <ContextMenuContent className="min-w-52">
            <ContextMenuItem onClick={() => insertRow("above")}>
              <ArrowUpToLine /> Insert row above
            </ContextMenuItem>
            <ContextMenuItem onClick={() => insertRow("below")}>
              <ArrowDownToLine /> Insert row below
            </ContextMenuItem>
            <ContextMenuItem onClick={duplicateRows} disabled={!activeRow}>
              <Copy /> Duplicate {rowWord}
            </ContextMenuItem>
            <ContextMenuSeparator />
            <ContextMenuItem onClick={clearRows} disabled={!activeRow}>
              <Eraser /> Clear {rowWord}
              <ContextMenuShortcut>Del</ContextMenuShortcut>
            </ContextMenuItem>
            <ContextMenuItem variant="destructive" onClick={deleteRows} disabled={!activeRow}>
              <Trash2 /> Delete {rowWord}
            </ContextMenuItem>
          </ContextMenuContent>
        </ContextMenu>

        {/* Status bar */}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
          <span className="tabular">
            {rows.length - blankRows} rows
            {filterIds && ` · showing ${visible.length} with problems`}
          </span>
          <span className="hidden md:inline">
            Double-click or Enter to edit · Right-click a row for options · Paste straight from Excel
          </span>
        </div>
      </div>

    </div>
  );
}
