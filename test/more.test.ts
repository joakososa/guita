// What Más needs to decide (docs/specs/categories.md, docs/specs/download.md).

import { describe, expect, it } from "vitest";
import { COMMON_WORDS } from "../web/rules/common-words.js";
import { daysWithoutCopy } from "../web/rules/download.js";
import { FIRST_CATEGORIES, freeColor, PALETTE } from "../web/rules/first-categories.js";
import { normalize } from "../web/rules/learned.js";

describe("the categories of the first time", () => {
  it("CAT-01 the proposed ones are those that the common words know, each with its colour", () => {
    // Given the categories where the common words go
    const known = [...new Set(COMMON_WORDS.values())];
    // When the first list is proposed
    const names = FIRST_CATEGORIES.map(({ name }) => normalize(name));
    // Then they are the same, without repeated names or colours
    expect(names.toSorted()).toEqual(known.toSorted());
    expect(new Set(FIRST_CATEGORIES.map(({ color }) => color)).size).toBe(names.length);
  });

  it("CAT-03 a new one gets a colour that no other has, while there are any", () => {
    // Given the first two colours in use, or all of them
    // When he adds a category
    // Then it gets the third one, or starts again
    expect(freeColor(PALETTE.slice(0, 2))).toBe(PALETTE[2]);
    expect(freeColor(PALETTE)).toBe(PALETTE[0]);
  });
});

describe("the reminder to download", () => {
  const now = Date.parse("2027-01-20T12:00:00Z");

  it("DWN-03 it reminds him when more than a week passed since the last full download", () => {
    // Given a last download of exactly a week ago, and one of a second more
    // When it is time to decide
    // Then only the second one reminds
    expect(daysWithoutCopy("2027-01-13T12:00:00Z", "2026-12-01T00:00:00Z", now)).toBeNull();
    expect(daysWithoutCopy("2027-01-13T11:59:59Z", undefined, now)).toBe(7);
    expect(daysWithoutCopy("2027-01-10T11:00:00Z", undefined, now)).toBe(10);
  });

  it("DWN-03 if he never downloaded, the week counts from when he began to use the app", () => {
    // Given that he never downloaded
    // When he began two days ago, nine days ago, or it is not known
    // Then only the second one reminds
    expect(daysWithoutCopy(null, "2027-01-18T12:00:00Z", now)).toBeNull();
    expect(daysWithoutCopy(null, "2027-01-11T12:00:00Z", now)).toBe(9);
    expect(daysWithoutCopy(null, undefined, now)).toBeNull();
  });
});
