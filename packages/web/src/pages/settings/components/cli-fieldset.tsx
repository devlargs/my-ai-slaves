import { Input, Label } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import type { CliFields, PermissionOption } from "../settings.types";
import { modelOrNull } from "../settings.utils";

interface CliFieldsetProps<M extends string> {
  legend: string;
  settings: CliFields<M>;
  modelPlaceholder: string;
  permissionOptions: PermissionOption<M>[];
  onChange: (patch: Partial<CliFields<M>>) => void;
}

/** One CLI's binary, model and permission mode (General card). */
export function CliFieldset<M extends string>({
  legend,
  settings,
  modelPlaceholder,
  permissionOptions,
  onChange,
}: CliFieldsetProps<M>) {
  return (
    <fieldset className="flex flex-col gap-2.5 rounded-lg border border-rule p-3.5">
      <legend className="px-1 text-xs font-semibold">{legend}</legend>
      <Label>Binary</Label>
      <Input value={settings.binary} onChange={(e) => onChange({ binary: e.target.value })} className="font-mono text-xs" />
      <Label>Model (blank = CLI default)</Label>
      <Input
        value={settings.model ?? ""}
        onChange={(e) => onChange({ model: modelOrNull(e.target.value) })}
        placeholder={modelPlaceholder}
        className="font-mono text-xs"
      />
      <Label>Permission mode</Label>
      <Select
        value={settings.permissionMode}
        onValueChange={(v) => onChange({ permissionMode: v as M })}
        options={permissionOptions}
      />
    </fieldset>
  );
}
