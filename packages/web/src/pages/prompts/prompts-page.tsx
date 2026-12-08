import { PlusIcon } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { pageColumn } from "@/lib/page-column";
import { NewPromptDialog } from "@/pages/prompts/components/new-prompt-dialog";
import { NoPrompts } from "@/pages/prompts/components/no-prompts";
import { PromptRows } from "@/pages/prompts/components/prompt-rows";
import { usePromptsPage } from "@/pages/prompts/use-prompts-page";

/** The saved prompt library: reusable prompts you bind to a task message or reply. */
export function PromptsPage() {
  const page = usePromptsPage();
  const { prompts, sorted } = page;

  return (
    <div className={pageColumn}>
      <PageHeader
        title="Prompts"
        className="items-start"
        description="Saved prompts you can bind to any task or reply with the Prompts button in the composer. They're sent as written, after the base prompts and before your message, in the order you added them, with any screenshots you attach to them."
        actions={
          <Button variant="signal" onClick={() => page.setAdding(true)}>
            <PlusIcon /> Add prompt
          </Button>
        }
      />

      <NewPromptDialog open={page.adding} onOpenChange={page.setAdding} onCreated={page.created} />

      {prompts?.length === 0 && <NoPrompts />}

      {sorted && sorted.length > 0 && (
        <Card className="overflow-hidden">
          <table className="w-full table-fixed text-[13px]">
            <thead>
              <tr className="border-b border-rule text-left text-muted-foreground">
                <th className="w-[38%] py-2 pr-4 pl-10 font-medium max-sm:w-auto">Name</th>
                <th className="px-3 py-2 font-medium max-sm:hidden">Prompt</th>
                <th className="w-12 px-2 py-2">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((p) => (
                <PromptRows
                  key={p.id}
                  prompt={p}
                  expanded={page.isExpanded(p.id)}
                  onToggle={() => page.toggle(p.id)}
                  onSaved={page.saved}
                  onDeleted={page.deleted}
                />
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
