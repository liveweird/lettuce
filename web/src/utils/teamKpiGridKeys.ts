// Keyboard navigation of the data-entry grid, decided purely from the key and the caret: Enter / Shift+Enter and the Up / Down arrows
// move along the column, Left / Right hop to the neighbouring EDITABLE column — but only when the caret is already at that edge of
// the text (or the whole text is selected), otherwise the arrow keeps moving the caret inside the text. Tab stays native.

export interface NavInput {
  key: string;
  shiftKey: boolean;
  /** The focused cell's row (index in the shown rows, newest first) and column (index in the grid's columns). */
  row: number;
  col: number;
  caretStart: number;
  caretEnd: number;
  textLength: number;
  rowCount: number;
  /** The indexes of the columns that can be edited, ascending. */
  editableCols: readonly number[];
}

export interface CellPosition {
  row: number;
  col: number;
}

function neighbourColumn(editableCols: readonly number[], col: number, step: 1 | -1): number | null {
  const at = editableCols.indexOf(col);
  if (at < 0) return null;
  return editableCols[at + step] ?? null;
}

/** The cell the key moves to, or `null` = let the browser handle it (also at an edge of the grid, where the key does nothing). */
export function nextCell(input: NavInput): CellPosition | null {
  const { key, shiftKey, row, col, caretStart, caretEnd, textLength, rowCount, editableCols } = input;
  if (key === "Enter" || key === "ArrowUp" || key === "ArrowDown") {
    const up = key === "ArrowUp" || (key === "Enter" && shiftKey);
    const target = up ? row - 1 : row + 1;
    return target >= 0 && target < rowCount ? { row: target, col } : null;
  }
  if (key !== "ArrowLeft" && key !== "ArrowRight") return null;
  const wholeSelected = caretStart === 0 && caretEnd === textLength;
  const left = key === "ArrowLeft";
  const atEdge = wholeSelected || (left ? caretStart === 0 && caretEnd === 0 : caretStart === textLength && caretEnd === textLength);
  if (!atEdge) return null;
  const target = neighbourColumn(editableCols, col, left ? -1 : 1);
  return target === null ? null : { row, col: target };
}
