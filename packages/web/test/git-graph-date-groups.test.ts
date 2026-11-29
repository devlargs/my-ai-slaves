import { describe, expect, it } from "vitest";
import { dateBucket, dateDividers } from "@/components/git-graph/date-groups";

const now = new Date(2026, 10, 30, 12, 0);
const ago = (days: number, hour = 10) => new Date(2026, 10, 30 - days, hour, 0).toISOString();

describe("dateBucket", () => {
  it("names calendar-day buckets like GitKraken", () => {
    expect(dateBucket(ago(0, 1), now)).toBe("today");
    expect(dateBucket(ago(1, 23), now)).toBe("yesterday");
    expect(dateBucket(ago(2), now)).toBe("2 days ago");
    expect(dateBucket(ago(6), now)).toBe("6 days ago");
    expect(dateBucket(ago(7), now)).toBe("last week");
    expect(dateBucket(ago(20), now)).toBe("2 weeks ago");
    expect(dateBucket(ago(45), now)).toBe("last month");
    expect(dateBucket(ago(200), now)).toBe("6 months ago");
    expect(dateBucket(ago(400), now)).toBe("last year");
    expect(dateBucket(ago(1200), now)).toBe("3 years ago");
  });
  it("treats future dates as today and ignores bad ones", () => {
    expect(dateBucket(ago(-2), now)).toBe("today");
    expect(dateBucket("nope", now)).toBeNull();
  });
});

describe("dateDividers", () => {
  it("labels the first row of each bucket and skips rows without a date", () => {
    expect(dateDividers([null, ago(0), ago(0), ago(1), ago(1), ago(2), ago(1)], now)).toEqual([
      null,
      "today",
      null,
      "yesterday",
      null,
      "2 days ago",
      "yesterday",
    ]);
  });
});
