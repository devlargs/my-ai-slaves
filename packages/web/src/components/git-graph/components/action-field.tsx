import { Input } from "@/components/ui/input";
import type { Field } from "@/components/git-graph/menu.types";

export interface ActionFieldProps {
  field: Field;
  value: string;
  autoFocus: boolean;
  onChange: (value: string) => void;
}

/** One of the action dialog's text fields, with its suggestions. */
export function ActionField({ field: f, value, autoFocus, onChange }: ActionFieldProps) {
  return (
    <label className="flex flex-col gap-1 text-xs text-ink-2">
      {f.label}
      {f.multiline ? (
        <textarea
          value={value}
          placeholder={f.placeholder}
          rows={4}
          onChange={(e) => onChange(e.target.value)}
          className="scroll-quiet resize-y rounded-md border border-rule bg-paper px-3 py-2 text-sm text-ink outline-none focus:border-signal"
        />
      ) : (
        <Input
          autoFocus={autoFocus}
          value={value}
          placeholder={f.placeholder}
          list={f.options ? `field-${f.key}` : undefined}
          onChange={(e) => onChange(e.target.value)}
          className="font-mono"
        />
      )}
      {f.options && (
        <datalist id={`field-${f.key}`}>
          {f.options.map((o) => (
            <option key={o} value={o} />
          ))}
        </datalist>
      )}
    </label>
  );
}
