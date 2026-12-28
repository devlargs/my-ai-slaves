import type { ServerMessage, TaskView } from "@my-ai-slaves/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as doneSound from "@/lib/done-sound";
import { handleServerMessage } from "@/lib/store/ws-messages";

vi.mock("@/lib/done-sound", async (original) => ({
  ...(await original<typeof import("@/lib/done-sound")>()),
  playDoneSound: vi.fn(async () => {}),
}));

const play = vi.mocked(doneSound.playDoneSound);
const send = (msg: ServerMessage) => handleServerMessage(msg, () => {});
const queue = (...statuses: TaskView["status"][]) =>
  send({ type: "queue.updated", tasks: statuses.map((status, i) => ({ id: `t${i}`, status }) as TaskView) });
const ended = () => send({ type: "notify", taskId: "t0", title: "Task ready for review", body: "One" });

describe("the sound when the queue is done", () => {
  beforeEach(() => play.mockClear());

  it("plays when a run ends and nothing is pending or running", () => {
    queue("running", "draft", "interrupted");
    queue("needs-review", "draft", "interrupted");
    expect(play).not.toHaveBeenCalled();
    ended();
    expect(play).toHaveBeenCalledTimes(1);
  });

  it("plays when the last task failed and left the queue", () => {
    queue();
    send({ type: "notify", taskId: "t0", title: "Task failed", body: "One: boom" });
    expect(play).toHaveBeenCalledTimes(1);
  });

  it.each(["pending", "running"] as const)("stays silent while a task is %s", (status) => {
    queue("needs-review", status);
    ended();
    expect(play).not.toHaveBeenCalled();
  });

  it("stays silent when the queue is emptied by hand", () => {
    queue("pending");
    queue();
    expect(play).not.toHaveBeenCalled();
  });
});
