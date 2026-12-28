import { ChevronDownIcon } from "lucide-react";
import type { ReactElement } from "react";
import type { FilterOption } from "@/components/filter-select/filter-select.types";
import { filterTriggerClass, pickedText, toggleValue } from "@/components/filter-select/filter-select.utils";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export interface FilterSelectProps<T extends string> {
  /** What it filters by ("Status"). */
  label: string;
  options: readonly FilterOption<T>[];
  /** How many tasks "All" lists. */
  total: number;
  /** The ticked options; none = all. */
  value: readonly T[];
  onChange: (value: T[]) => void;
}

/** A multi-select filter dropdown: All, then each option with its count. It stays open while ticking. */
export function FilterSelect<T extends string>({ label, options, total, value, onChange }: FilterSelectProps<T>): ReactElement {
  const picked = pickedText(options, value);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className={filterTriggerClass(picked !== null)}>
        <span className="truncate">
          {label}
          {picked !== null && `: ${picked}`}
        </span>
        <ChevronDownIcon className="size-3 shrink-0" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" sideOffset={4} aria-label={`Filter by ${label.toLowerCase()}`} className="max-w-72">
        <DropdownMenuCheckboxItem checked={value.length === 0} onCheckedChange={() => onChange([])}>
          <span className="flex-1">All</span>
          <span className="num text-[11px] text-muted-foreground">{total}</span>
        </DropdownMenuCheckboxItem>
        {options.length > 0 && <DropdownMenuSeparator />}
        {options.map((o) => (
          <DropdownMenuCheckboxItem
            key={o.value}
            checked={value.includes(o.value)}
            onCheckedChange={() => onChange(toggleValue(options, value, o.value))}
          >
            <span className="min-w-0 flex-1 truncate" title={o.label}>
              {o.label}
            </span>
            <span className="num text-[11px] text-muted-foreground">{o.count}</span>
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
