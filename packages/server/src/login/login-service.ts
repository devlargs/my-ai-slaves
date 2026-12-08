import { randomUUID } from "node:crypto";
import { homedir } from "node:os";
import type { LoginState, LoginStatus } from "@my-ai-slaves/shared";
import { type IPty, spawn } from "node-pty";
import type { AdapterRegistry } from "../providers";
import { resolveSpawn } from "../providers/spawn";
import type { AccountService } from "../services/account-service";
import { badRequest, conflict, notFound } from "../services/common";
import type { DataStores } from "../storage/data-stores";

// biome-ignore-start lint/suspicious/noControlCharactersInRegex: matching terminal escapes on purpose
const OSC = /\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)/g; // e.g. hyperlinks
const CSI = /\u001b\[[0-?]*[ -/]*[@-~]/g; // colours, cursor moves
const ESC = /\u001b[@-Z\\-_]/g;
// biome-ignore-end lint/suspicious/noControlCharactersInRegex: matching terminal escapes on purpose
const URL_RE = /https:\/\/[^\s"'<>]+/;
const CODE_PROMPT_LINE = /paste code/i;
/** The CLI waiting for a code: its prompt is the last thing on screen. */
const ENDS_WITH_PROMPT = /paste code[^\n]*>\s*$/i;

const OUTPUT_TAIL = 6000;
const LOGIN_TIMEOUT_MS = 15 * 60_000;
const VERIFY_POLL_MS = 2000;
const VERIFY_POLL_LIMIT_MS = 60_000;
const FORGET_AFTER_MS = 10 * 60_000;

export function plainText(raw: string): string {
  return raw.replace(OSC, "").replace(CSI, "").replace(ESC, "").replace(/\r\n?/g, "\n");
}

const isFinal = (status: LoginStatus) => status === "success" || status === "failed" || status === "cancelled";

interface Session {
  state: LoginState;
  pty: IPty;
  alive: boolean;
  raw: string;
  /** A pasted code being checked: the code, the screen before it was sent and what came after. */
  submitted: { code: string; before: string; after: string } | null;
  /** A Cursor account on an SSH host: never status-checked, so its login command's exit code is the result. */
  exitDecides: boolean;
  /** The adapter's auto answers not given yet (each is typed once, when its text shows). */
  pendingAnswers: { match: RegExp; send: string }[];
  timers: NodeJS.Timeout[];
}

export interface LoginEvents {
  loginUpdated(state: LoginState): void;
  /** Called after a successful login (e.g. to wake the queue). */
  onLoggedIn?(accountId: string): void;
}

/**
 * Logs accounts in from the app, like running the CLI's login yourself: the CLI (in a hidden
 * pseudo-terminal) opens your browser, you sign in on the provider's site, and its local callback
 * completes the login. We pick out the link (to re-open it) and, for Claude, can pass back a pasted code.
 * Credentials end up in the account's own config dir / Keychain entry, never in our files.
 */
export class LoginService {
  private readonly sessions = new Map<string, Session>();

  constructor(
    private readonly stores: DataStores,
    private readonly accounts: AccountService,
    private readonly adapters: AdapterRegistry,
    private readonly events: LoginEvents,
  ) {}

  get(loginId: string): LoginState {
    const session = this.sessions.get(loginId);
    if (!session) throw notFound("That login session has ended. Start a new one.");
    return session.state;
  }

  /** The account a login session is for (undefined once it's gone). */
  accountOf(loginId: string): string | undefined {
    return this.sessions.get(loginId)?.state.accountId;
  }

  async start(accountId: string): Promise<LoginState> {
    const account = await this.accounts.get(accountId);
    if (account.blocked) throw conflict(account.blocked);
    for (const s of this.sessions.values()) {
      if (s.state.accountId === accountId && !isFinal(s.state.status)) this.finish(s, "cancelled", "Replaced by a new login.");
    }

    const settings = await this.stores.settings.read();
    const adapter = this.adapters[account.provider];
    const profile = adapter.login ?? {};
    const spec = adapter.loginCommand(await this.accounts.context(account), settings);
    // Remote accounts log in on the server through `ssh -tt`, so the CLI still sees a terminal.
    let launch: ReturnType<typeof resolveSpawn>;
    try {
      launch = resolveSpawn(spec, { tty: true });
    } catch (error) {
      throw badRequest((error as Error).message);
    }
    // node-pty takes a Windows cmd.exe route's pre-quoted args as one command-line string.
    let pty: IPty;
    try {
      pty = spawn(launch.command, launch.windowsVerbatimArguments ? launch.args.join(" ") : launch.args, {
        name: "xterm-256color",
        cols: 500, // wide, so long sign-in links are never wrapped
        rows: 50,
        cwd: launch.cwd ?? homedir(),
        env: launch.env,
      });
    } catch (error) {
      // e.g. the CLI isn't installed: say so in the dialog instead of leaving it waiting.
      throw badRequest(`Could not start the login (${launch.command}): ${(error as Error).message}`);
    }

    const session: Session = {
      state: {
        loginId: randomUUID(),
        accountId,
        provider: account.provider,
        status: "starting",
        url: null,
        acceptsCode: account.provider === "claude-code" || profile.acceptsCode === true,
        message: "Starting the login…",
        email: null,
        output: "",
      },
      pty,
      alive: true,
      raw: "",
      submitted: null,
      exitDecides: account.provider === "cursor-agent" && !!account.host,
      pendingAnswers: [...(profile.autoAnswers ?? [])],
      timers: [],
    };
    this.sessions.set(session.state.loginId, session);

    pty.onData((data) => this.onOutput(session, data));
    pty.onExit(({ exitCode }) => {
      session.alive = false;
      void this.onExit(session, exitCode);
    });
    session.timers.push(setTimeout(() => this.finish(session, "failed", "Timed out. Start the login again."), LOGIN_TIMEOUT_MS));
    // A CLI that keeps running once signed in (Antigravity): its status says when the login is done.
    if (profile.pollStatusMs) this.pollWhileOpen(session, profile.pollStatusMs);

    this.publish(session);
    return session.state;
  }

  submitCode(loginId: string, code: string): LoginState {
    const session = this.sessions.get(loginId);
    if (!session) throw notFound("That login session has ended. Start a new one.");
    if (!session.state.acceptsCode || session.state.status !== "open-url" || !session.alive) {
      throw conflict("This login isn't waiting for a code.");
    }
    const trimmed = code.trim();
    if (!trimmed) throw conflict("Paste the code shown on the sign-in page.");

    session.submitted = { code: trimmed, before: plainText(session.raw), after: "" };
    session.pty.write(`${trimmed}\r`);
    this.update(session, { status: "verifying", message: "Checking the code…" });
    this.pollUntilLoggedIn(session);
    return session.state;
  }

  cancel(loginId: string): LoginState {
    const session = this.sessions.get(loginId);
    if (!session) throw notFound("That login session has ended.");
    if (!isFinal(session.state.status)) this.finish(session, "cancelled", "Login cancelled.");
    return session.state;
  }

  closeAll(): void {
    for (const s of this.sessions.values()) if (!isFinal(s.state.status)) this.finish(s, "cancelled", "Server stopped.");
  }

  // ── internals ────────────────────────────────────────────────────────────

  /**
   * After a pasted code: was it turned down? Only when the CLI said something new (its error) and then
   * asked again. Not when the prompt merely shows up again: the first one can arrive after a quick
   * paste, and a Windows console repaints the whole screen (prompt included) after the code is typed.
   * Returns the CLI's words, or null.
   */
  private rejection(session: Session): string | null {
    const submitted = session.submitted;
    if (!submitted) return null;
    const after = plainText(submitted.after);
    if (!ENDS_WITH_PROMPT.test(after)) return null;
    const said = after
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l && l !== submitted.code && !CODE_PROMPT_LINE.test(l) && !submitted.before.includes(l));
    return said.length ? said.slice(-2).join(" ") : null;
  }

  private onOutput(session: Session, data: string): void {
    session.raw = (session.raw + data).slice(-100_000);
    if (isFinal(session.state.status)) return;
    const text = plainText(session.raw);
    // Only look at complete lines: output arrives in chunks and a link can be cut mid-way.
    const completeLines = text.slice(0, text.lastIndexOf("\n") + 1);
    const url = URL_RE.exec(completeLines)?.[0] ?? session.state.url;
    const output = text.slice(-OUTPUT_TAIL);

    if (session.submitted) session.submitted.after = (session.submitted.after + data).slice(-100_000);
    const answer = session.pendingAnswers.find((a) => a.match.test(text));
    if (answer && session.alive) {
      session.pendingAnswers = session.pendingAnswers.filter((a) => a !== answer);
      session.pty.write(answer.send);
    }
    const rejected = session.state.status === "verifying" ? this.rejection(session) : null;
    if (rejected !== null) {
      // Asked for the code again after an error: the one we sent was turned down.
      session.submitted = null;
      this.update(session, { status: "open-url", url, output, message: `That code didn't work. ${rejected}` });
      return;
    }
    if (session.state.status === "starting" && url) {
      this.update(session, {
        status: "open-url",
        url,
        output,
        message: "A sign-in page opened in your browser. Sign in there; this finishes by itself.",
      });
      return;
    }
    this.update(session, { url, output });
  }

  private async onExit(session: Session, exitCode: number): Promise<void> {
    if (isFinal(session.state.status)) return;
    // The command has ended, so nothing can be cut off any more: a link on the last line (which a
    // Windows console may not end with a line break) counts too.
    const url = session.state.url ?? URL_RE.exec(plainText(session.raw))?.[0] ?? null;
    this.update(session, { url, status: "verifying", message: "Checking the login…" });
    if (session.exitDecides ? await this.loginExitedOk(session, exitCode) : await this.isLoggedIn(session)) {
      this.finish(session, "success", session.state.email ? `Logged in as ${session.state.email}.` : "Logged in.");
      return;
    }
    const tail = plainText(session.raw)
      .trim()
      .split("\n")
      .filter((l) => l.trim())
      .slice(-3)
      .join(" ");
    this.finish(session, "failed", tail || `The login command exited with code ${exitCode}.`);
  }

  /** After a code is pasted, don't depend on the CLI exiting: check the login every few seconds. */
  private pollUntilLoggedIn(session: Session): void {
    const startedAt = Date.now();
    const tick = async () => {
      if (isFinal(session.state.status) || session.state.status !== "verifying") return;
      if (await this.isLoggedIn(session)) {
        this.finish(session, "success", session.state.email ? `Logged in as ${session.state.email}.` : "Logged in.");
        return;
      }
      if (Date.now() - startedAt < VERIFY_POLL_LIMIT_MS) session.timers.push(setTimeout(() => void tick(), VERIFY_POLL_MS));
    };
    session.timers.push(setTimeout(() => void tick(), VERIFY_POLL_MS));
  }

  /**
   * The login command keeps running once signed in: check the status every `everyMs` until it says logged in, then
   * finish (which stops the CLI). Stops with the session.
   */
  private pollWhileOpen(session: Session, everyMs: number): void {
    let checking = false;
    const tick = async () => {
      if (isFinal(session.state.status)) return;
      if (!checking && session.state.status !== "verifying") {
        checking = true;
        try {
          if (await this.isLoggedIn(session)) {
            if (!isFinal(session.state.status)) {
              this.finish(session, "success", session.state.email ? `Logged in as ${session.state.email}.` : "Logged in.");
            }
            return;
          }
        } finally {
          checking = false;
        }
      }
      if (!isFinal(session.state.status)) session.timers.push(setTimeout(() => void tick(), everyMs));
    };
    session.timers.push(setTimeout(() => void tick(), everyMs));
  }

  /**
   * A remote Cursor login (cli-login › "Remote Cursor login result"): exit code 0 means logged in. The
   * account's check runs no command on the server; it only moves a "logged out" account back to unknown.
   */
  private async loginExitedOk(session: Session, exitCode: number): Promise<boolean> {
    if (exitCode !== 0) return false;
    await this.accounts.checkAuth(session.state.accountId).catch(() => undefined);
    return true;
  }

  private async isLoggedIn(session: Session): Promise<boolean> {
    try {
      const view = await this.accounts.checkAuth(session.state.accountId); // also saves + broadcasts the status
      const ok = view.status !== "logged-out" && view.status !== "unknown";
      if (ok) session.state = { ...session.state, email: view.email };
      return ok;
    } catch {
      return false;
    }
  }

  private finish(session: Session, status: LoginStatus, message: string): void {
    for (const t of session.timers) clearTimeout(t);
    session.timers = [];
    if (session.alive) {
      session.alive = false;
      try {
        session.pty.kill();
      } catch {
        // already gone
      }
    }
    this.update(session, { status, message });
    if (status === "success") this.events.onLoggedIn?.(session.state.accountId);
    setTimeout(() => this.sessions.delete(session.state.loginId), FORGET_AFTER_MS).unref();
  }

  private update(session: Session, patch: Partial<LoginState>): void {
    session.state = { ...session.state, ...patch };
    this.publish(session);
  }

  private publish(session: Session): void {
    this.events.loginUpdated(session.state);
  }
}
