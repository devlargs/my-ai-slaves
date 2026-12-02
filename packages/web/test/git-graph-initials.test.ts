import { describe, expect, it } from "vitest";
import { initial } from "../src/components/git-graph/initials";

describe("initial", () => {
  it("takes the first name's and the surname's first letters", () => {
    expect(initial("Ralph Largo")).toBe("RL");
    expect(initial("ralph de la cruz")).toBe("RC");
    expect(initial("  Ana   María  ")).toBe("AM");
    expect(initial("Émile Zola")).toBe("ÉZ");
  });

  it("uses one letter for a one-word name and ? for none", () => {
    expect(initial("devlargs")).toBe("D");
    expect(initial("")).toBe("?");
    expect(initial("   ")).toBe("?");
  });

  it("splits dotted / dashed handles and ignores a trailing email or note", () => {
    expect(initial("john.doe")).toBe("JD");
    expect(initial("Jane Doe <jane@example.com>")).toBe("JD");
    expect(initial("dependabot[bot]")).toBe("D");
  });
});
