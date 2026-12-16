import { vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { renderWithProviders, screen } from "../test/render";
import PageHelpDialog from "./PageHelpDialog";

const { loadPageHelpDetailsMock } = vi.hoisted(() => ({
  loadPageHelpDetailsMock: vi.fn<() => Promise<void>>(),
}));

vi.mock("../i18n", async (importOriginal) => ({
  ...await importOriginal<typeof import("../i18n")>(),
  loadPageHelpDetails: loadPageHelpDetailsMock,
}));

beforeEach(() => {
  loadPageHelpDetailsMock.mockReset();
});

test("shows a localized error and remains closable when contextual help cannot load", async () => {
  loadPageHelpDetailsMock.mockRejectedValueOnce(new Error("chunk unavailable"));
  const onClose = vi.fn();
  renderWithProviders(<PageHelpDialog id="goalForm" onClose={onClose} />);

  expect(await screen.findByRole("alert")).toHaveTextContent("The action failed. Please try again.");
  await userEvent.click(screen.getByRole("button", { name: "Close" }));
  expect(onClose).toHaveBeenCalledOnce();
});

test("uses eager section instructions without loading the contextual-help chunk", () => {
  renderWithProviders(<PageHelpDialog id="shares" onClose={vi.fn()} />);

  expect(screen.getByText(/Shared collects documents/)).toBeVisible();
  expect(screen.getByText(/Shared by me lists what you have shared/)).toBeVisible();
  expect(loadPageHelpDetailsMock).not.toHaveBeenCalled();
});
