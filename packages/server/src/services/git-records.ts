import { randomBytes } from "node:crypto";

/**
 * A `--format` for git output that carries free text (subjects, bodies, names, reflog messages), and its parser.
 *
 * A commit message can contain any byte, the 0x1F / 0x1E separators too, so fixed separators let a crafted
 * subject split one commit into several records or shift its fields. Each call gets its own random
 * separators instead: the text git prints can't contain them, since nobody knows them before the command runs.
 * A record without exactly the expected number of fields is dropped.
 */
export function gitRecords(fields: readonly string[]): { format: string; parse(out: string): string[][] } {
  const tag = randomBytes(12).toString("hex");
  const field = `\x1f${tag}\x1f`;
  const record = `\x1e${tag}\x1e`;
  return {
    format: `${fields.join(`%x1f${tag}%x1f`)}%x1e${tag}%x1e`,
    parse(out) {
      const records: string[][] = [];
      for (const raw of out.split(record)) {
        // git ends every record with a newline, which lands in front of the next one.
        const text = raw.replace(/^\r?\n/, "");
        if (!text.trim()) continue;
        const values = text.split(field);
        if (values.length === fields.length) records.push(values);
      }
      return records;
    },
  };
}
