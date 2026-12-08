import { formatCount, full } from "@/pages/stats/stats.utils";

interface NumProps {
  value: number;
}

export function Num({ value }: NumProps) {
  return (
    <span className="num" title={full.format(value)}>
      {formatCount(value)}
    </span>
  );
}
