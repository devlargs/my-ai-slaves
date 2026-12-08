import { BackgroundTasks } from "@/components/background-tasks";
import { LiveRow, type UserLabels } from "@/components/live-rows";
import { cn } from "@/lib/utils";
import { workingReason } from "@/lib/working-reason";
import { ITEM_WINDOW } from "./live-output.types";
import { StreamingMarkdown } from "./streaming-markdown";
import type { LiveOutputState } from "./use-live-output";
import { WorkingRow } from "./working-row";
import { ShowEarlier } from "./show-earlier";

type ItemOutputProps = { live: LiveOutputState; labels: UserLabels; running: boolean };

/** The output as rows: messages, tool calls, the reply streaming in, and what the run is doing now. */
export function ItemOutput({ live, labels, running }: ItemOutputProps) {
  const { full, fullScreen, hiddenItems, shownItems, streaming, working, current, background } = live;
  return (
    <div className={cn("flex flex-col gap-2 px-4 py-3.5", !full && "max-w-3xl 2xl:max-w-5xl 3xl:mx-auto 3xl:w-full", !full && fullScreen && "mx-auto w-full")}>
      <ShowEarlier hidden={hiddenItems} step={ITEM_WINDOW * 2} onMore={live.moreItems} />
      {shownItems.map((item, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: append-only
        <div key={hiddenItems + i} className="offscreen-skip">
          <LiveRow item={item} labels={labels} full={full} running={running} ticking={hiddenItems + i === live.currentPrompt} />
        </div>
      ))}
      {streaming && (
        <div>
          <StreamingMarkdown text={streaming} />
          <span className="mt-1 inline-block h-3.5 w-0.75 animate-pulse rounded-full bg-signal align-middle motion-reduce:animate-none" />
        </div>
      )}
      {working && (
        <WorkingRow
          reason={workingReason(live.items, { background, compacting: live.compacting, turnEnded: live.turnEnded })}
          since={current?.type === "user" ? current.at : undefined}
          lastOutputAt={live.lastOutputAt}
        />
      )}
      {background.length > 0 && <BackgroundTasks tasks={background} running={running} full={full} labels={labels} />}
    </div>
  );
}
