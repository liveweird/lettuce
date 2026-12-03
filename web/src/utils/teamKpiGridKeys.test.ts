import { describe, expect, test } from "vitest";
import { nextCell, type NavInput } from "./teamKpiGridKeys";

const base: NavInput = {
  key: "",
  shiftKey: false,
  row: 1,
  col: 1,
  caretStart: 2,
  caretEnd: 2,
  textLength: 4,
  rowCount: 3,
  editableCols: [0, 1, 3],
};
const press = (over: Partial<NavInput>) => nextCell({ ...base, ...over });

describe("nextCell", () => {
  test("Enter goes down, Shift+Enter up, the arrows likewise, in the same column", () => {
    expect(press({ key: "Enter" })).toEqual({ row: 2, col: 1 });
    expect(press({ key: "Enter", shiftKey: true })).toEqual({ row: 0, col: 1 });
    expect(press({ key: "ArrowDown" })).toEqual({ row: 2, col: 1 });
    expect(press({ key: "ArrowUp" })).toEqual({ row: 0, col: 1 });
  });

  test("at the top and bottom edges the key does nothing", () => {
    expect(press({ key: "ArrowUp", row: 0 })).toBeNull();
    expect(press({ key: "Enter", shiftKey: true, row: 0 })).toBeNull();
    expect(press({ key: "ArrowDown", row: 2 })).toBeNull();
    expect(press({ key: "Enter", row: 2 })).toBeNull();
  });

  test("Left / Right keep moving the caret inside the text", () => {
    expect(press({ key: "ArrowLeft" })).toBeNull();
    expect(press({ key: "ArrowRight" })).toBeNull();
    expect(press({ key: "ArrowLeft", caretStart: 0, caretEnd: 2 })).toBeNull();
    expect(press({ key: "ArrowRight", caretStart: 2, caretEnd: 4 })).toBeNull();
  });

  test("Left / Right hop to the neighbouring editable column at the text's edge or with everything selected", () => {
    expect(press({ key: "ArrowLeft", caretStart: 0, caretEnd: 0 })).toEqual({ row: 1, col: 0 });
    expect(press({ key: "ArrowRight", caretStart: 4, caretEnd: 4 })).toEqual({ row: 1, col: 3 }); // skips the read-only column 2
    expect(press({ key: "ArrowRight", caretStart: 0, caretEnd: 4 })).toEqual({ row: 1, col: 3 });
    expect(press({ key: "ArrowLeft", caretStart: 0, caretEnd: 4 })).toEqual({ row: 1, col: 0 });
    expect(press({ key: "ArrowRight", textLength: 0, caretStart: 0, caretEnd: 0 })).toEqual({ row: 1, col: 3 });
  });

  test("no neighbour at the first or last editable column", () => {
    expect(press({ key: "ArrowLeft", col: 0, caretStart: 0, caretEnd: 0 })).toBeNull();
    expect(press({ key: "ArrowRight", col: 3, caretStart: 4, caretEnd: 4 })).toBeNull();
    expect(press({ key: "ArrowRight", col: 2, caretStart: 4, caretEnd: 4 })).toBeNull();
  });

  test("Tab and other keys stay native", () => {
    expect(press({ key: "Tab" })).toBeNull();
    expect(press({ key: "a" })).toBeNull();
  });
});
