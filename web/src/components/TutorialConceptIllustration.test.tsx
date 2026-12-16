import { render, screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import TutorialConceptIllustration, { type TutorialConceptIllustrationKind } from "./TutorialConceptIllustration";

describe("TutorialConceptIllustration", () => {
  test.each([
    ["carryOver", "An open action item moves from the previous 1:1"],
    ["leaveBudget", "The remaining paid leave budget equals"],
    ["pulsePrivacy", "Encrypted individual responses become"],
    ["impactStory", "An impact entry tells one story"],
  ] satisfies ReadonlyArray<[TutorialConceptIllustrationKind, string]>) (
    "%s has a screen-reader description while keeping its visual labels decorative",
    (kind, description) => {
      const { container } = render(<TutorialConceptIllustration kind={kind} />);

      expect(screen.getByText(new RegExp(description))).toBeInTheDocument();
      expect(container.querySelector("[aria-hidden='true']")).not.toBeNull();
    },
  );
});
