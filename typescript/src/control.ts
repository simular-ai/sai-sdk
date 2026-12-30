/**
 * Direct control: drive a computer with Simulang. No agent.
 *
 * Maps to `/v1/machines/{id}/control`, a lease on the machine: at most one per
 * machine, so the machine id is the handle. Research preview, open to every
 * account; model calls the code makes (`callLLM`, `ground`, `stateSatisfies`)
 * are billed as usual.
 */

import { BlockError, GoneError } from './errors.js'
import type { Http } from './http.js'
import { idOf, type MachineRef } from './machines.js'
import { parseExecResult, type ExecResult, type LearnResult } from './types.js'

/** Options of `ControlLease.exec` and `run`. */
export interface ExecOptions {
  /** How long the block may run, in ms. Default 120000 (2 minutes), at most 300000. */
  timeoutMs?: number
  /**
   * Check each action that changes something (click, type, key press, navigation, file write)
   * with the step verifier before it runs, and stop the block at an action it refuses: the result
   * then has `error.kind` `blocked` and `error.blocked`. Each check is a billed model call. To run
   * one call without a check, pass `verify: false` in that call's arguments in the Simulang code,
   * e.g. `await page.click({ ref: 'e12', intent: '...', verify: false })`.
   */
  verify?: boolean
  /**
   * What the block is for, e.g. "Read the title of the top story on Hacker News" (at most 2000
   * characters). With `verify`, the verifier judges each action against it, along with the
   * action's own `intent`. Ignored without `verify`.
   */
  intent?: string
}

function controlPath(machineId: string): string {
  return `/v1/machines/${encodeURIComponent(machineId)}/control`
}

export class Control {
  constructor(private readonly http: Http) {}

  /**
   * Take a computer. Resolves once the lease holds it, up to ~3
   * minutes when a Sai task holds it or it has to start; at once if the lease
   * is already open. Close it when done (`await using`, or `try/finally`):
   * Sai's tasks on that computer wait until then.
   */
  async open(opts: { machine: MachineRef }): Promise<ControlLease> {
    const machineId = idOf(opts.machine)
    const d = await this.http.json<Record<string, unknown>>('POST', controlPath(machineId), {
      timeoutMs: 240_000,
    })
    return new ControlLease(this.http, machineId, Number(d.expiresAfterIdleSec ?? 0))
  }
}

export class ControlLease {
  private closed = false
  private readonly path: string

  constructor(
    private readonly http: Http,
    readonly machineId: string,
    readonly idleTimeoutSec: number,
  ) {
    this.path = controlPath(machineId)
  }

  async [Symbol.asyncDispose](): Promise<void> {
    await this.close()
  }

  /**
   * Run one Simulang (JavaScript) block. Use `var` for anything the next block
   * needs. A block that throws, times out or is interrupted still resolves:
   * check `result.error`. Throws `GoneError` once the lease has ended (closed,
   * idle, taken by a Sai task, or the computer stopped answering): open again.
   * With `verify`, the step verifier checks each action first; see `ExecOptions`.
   */
  async exec(code: string, opts: ExecOptions = {}): Promise<ExecResult> {
    const body: Record<string, unknown> = { code }
    if (opts.timeoutMs !== undefined) body.timeoutMs = opts.timeoutMs
    if (opts.verify) body.verify = true
    if (opts.intent) body.intent = opts.intent
    const d = await this.http.json<Record<string, unknown>>('POST', `${this.path}/exec`, {
      json: body,
      timeoutMs: (opts.timeoutMs ?? 120_000) + 45_000,
    })
    return parseExecResult(d)
  }

  /**
   * Run code from `sai.learn.create()`: its `main` with `inputs` over the parameters' defaults
   * (an argument to `main` replaces its whole default object, so missing inputs keep their
   * defaults). `main`'s return value is `result.result`. A string runs as code with `inputs` as is.
   */
  async run(
    learned: LearnResult | string,
    inputs: Record<string, string | number | boolean> = {},
    opts: ExecOptions = {},
  ): Promise<ExecResult> {
    const code = typeof learned === 'string' ? learned : learned.code
    const defaults =
      typeof learned === 'string'
        ? {}
        : Object.fromEntries(learned.parameters.map((p) => [p.name, p.defaultValue]))
    return this.exec(`${code}\nawait main(${JSON.stringify({ ...defaults, ...inputs })})`, opts)
  }

  /** Run a shell command: `{ stdout, stderr, exitCode, timedOut }`. */
  async shell(
    command: string,
    opts: { cwd?: string; timeoutMs?: number } = {},
  ): Promise<{ stdout: string; stderr: string; exitCode: number; timedOut: boolean }> {
    const args: Record<string, unknown> = { command }
    if (opts.cwd) args.cwd = opts.cwd
    const r = await this.exec(`await machine.exec(${JSON.stringify(args)})`, {
      timeoutMs: opts.timeoutMs,
    })
    raiseOnBlockError(r)
    return r.result as { stdout: string; stderr: string; exitCode: number; timedOut: boolean }
  }

  async readFile(path: string): Promise<string> {
    const r = await this.exec(`await machine.readFile(${JSON.stringify({ path })})`)
    raiseOnBlockError(r)
    return r.result as string
  }

  async writeFile(path: string, text: string): Promise<void> {
    const r = await this.exec(
      `await machine.writeToFile(${JSON.stringify({ path, text, overwrite: true })})`,
    )
    raiseOnBlockError(r)
  }

  /**
   * The whole screen as image bytes (usually JPEG; use `exec` for the MIME type). Needs the
   * computer's screen-capture service; throws `BlockError` where it is off (a page or app
   * snapshot still carries an image).
   */
  async screenshot(): Promise<Uint8Array> {
    const r = await this.exec('var __sai_page = await machine.pageContent(); null')
    raiseOnBlockError(r)
    if (!r.screenshot) {
      throw new BlockError(
        'exception',
        r.screenshotOmitted ? 'screenshot too large to return' : 'no screenshot',
      )
    }
    return r.screenshot
  }

  /** Stop the running block at its next step. False if nothing was running. */
  async interrupt(): Promise<boolean> {
    const d = await this.http.json<{ interrupted?: boolean } | null>(
      'POST',
      `${this.path}/interrupt`,
    )
    return Boolean(d?.interrupted)
  }

  /** `{ status: open|closed, closedReason?, lastExecAt, ... }`. */
  get(): Promise<Record<string, unknown>> {
    return this.http.json('GET', this.path)
  }

  /** Clear the REPL and release the computer. Safe to call twice. */
  async close(): Promise<void> {
    if (this.closed) return
    try {
      await this.http.request('DELETE', this.path)
    } catch (err) {
      if (!(err instanceof GoneError)) throw err
    }
    this.closed = true
  }
}

function raiseOnBlockError(r: ExecResult): void {
  if (r.error) throw new BlockError(r.error.kind, r.error.message)
}
