import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { ROOT } from './config.js';

const WORKER = path.join(ROOT, 'bin', 'twitch.py');
const PYTHON = path.join(ROOT, '.venv', 'bin', 'python');
const OPEN_TIMEOUT_MS = 20000;

/** A Twitch VOD link (twitch.tv/videos/<id>), the only kind streamlink can start partway. */
export function isVod(url) {
  return /^https?:\/\/(?:www\.|m\.)?twitch\.tv\/(?:[\w-]+\/)?v(?:ideos?)?\/\d+/i.test(url ?? '');
}

/**
 * Wraps streamlink, used for Twitch. streamlink filters Twitch's ad segments
 * out of the stream (always on since streamlink 6) and serves the result over
 * local HTTP, which mpv then plays.
 *
 * A long-running worker (bin/twitch.py) keeps streamlink loaded, so a stream
 * doesn't pay Python's start-up and streamlink's imports every time. If the
 * worker isn't running, streamlink's command line does the same job.
 */
export default class Streamlink {
  constructor(config, log) {
    this.config = config;
    this.log = log;
    this.proc = null; // the command-line fallback, while it serves a stream
    this.worker = null; // bin/twitch.py, once it's ready
    this.pending = new Map();
    this.nextId = 1;
    this.restartDelay = 2000;
    this.stopped = false;
    // What the worker currently serves, so close() knows whether to ask it.
    this.workerServing = false;
  }

  /** Starts the worker. Without a .venv, every stream uses the command line. */
  start() {
    if (!fs.existsSync(PYTHON)) return;
    const proc = spawn(PYTHON, [WORKER], { stdio: ['pipe', 'pipe', 'pipe'] });
    readline.createInterface({ input: proc.stdout }).on('line', (line) => this.#onLine(proc, line));
    proc.stderr.on('data', (d) => this.log.debug('[twitch.py]', d.toString().trim()));
    proc.on('error', (e) => this.log.warn('Twitch worker failed to start:', e.message));
    proc.on('exit', (code, signal) => {
      if (this.worker === proc) this.worker = null;
      this.workerServing = false;
      for (const p of this.pending.values()) p.reject(new Error('Twitch worker exited'));
      this.pending.clear();
      if (this.stopped) return;
      this.log.warn(`Twitch worker exited (code ${code}, signal ${signal}), restarting in ${this.restartDelay / 1000}s`);
      setTimeout(() => this.start(), this.restartDelay).unref();
      this.restartDelay = Math.min(this.restartDelay * 2, 60000);
    });
  }

  stop() {
    this.stopped = true;
    this.worker?.kill();
  }

  #onLine(proc, line) {
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      return this.log.debug('[twitch.py]', line);
    }
    if (msg.ready) {
      this.worker = proc;
      this.restartDelay = 2000;
      return this.log.info('Twitch worker ready');
    }
    const p = this.pending.get(msg.id);
    if (!p) return;
    this.pending.delete(msg.id);
    if (msg.ok) p.resolve(msg);
    else p.reject(new Error(`streamlink: ${msg.error}`));
  }

  #ask(msg, timeout) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error('streamlink did not start in time'));
      }, timeout);
      this.pending.set(id, {
        resolve: (r) => { clearTimeout(timer); resolve(r); },
        reject: (e) => { clearTimeout(timer); reject(e); },
      });
      this.worker.stdin.write(`${JSON.stringify({ id, ...msg })}\n`);
    });
  }

  /**
   * Starts streamlink for `url` and resolves with the local URL mpv should open.
   * `start` (seconds) starts a VOD (twitch.tv/videos/…) there; live streams and
   * clips ignore it.
   */
  async open(url, quality, { start = 0 } = {}) {
    await this.close();
    if (!this.worker) return this.#openCli(url, quality, { start });
    this.log.info('streamlink worker: opening', url);
    this.workerServing = true;
    try {
      const { url: local } = await this.#ask({ cmd: 'open', url, quality, start }, OPEN_TIMEOUT_MS);
      return local;
    } catch (e) {
      await this.close();
      throw e;
    }
  }

  async #openCli(url, quality, { start = 0 } = {}) {
    const { streamlinkPath } = this.config;
    // No --player-external-http-port: a random free port avoids clashing with
    // a previous instance that hasn't released its socket yet.
    const args = [
      '--player-external-http',
      '--player-external-http-interface', '127.0.0.1',
      '--stream-segment-threads', '2',
      ...(start > 0 && isVod(url) ? ['--hls-start-offset', String(Math.floor(start))] : []),
      url,
      quality,
    ];
    this.log.info('starting streamlink for', url);
    const proc = spawn(streamlinkPath, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    this.proc = proc;

    return new Promise((resolve, reject) => {
      let output = '';
      const timer = setTimeout(() => {
        reject(new Error('streamlink did not start in time'));
        this.close();
      }, OPEN_TIMEOUT_MS);
      const onData = (d) => {
        const text = d.toString();
        output += text;
        this.log.debug('[streamlink]', text.trim());
        const m = output.match(/https?:\/\/127\.0\.0\.1:\d+\/?/);
        if (m) {
          clearTimeout(timer);
          resolve(m[0]);
        }
      };
      proc.stdout.on('data', onData);
      proc.stderr.on('data', onData);
      proc.on('error', (e) => {
        clearTimeout(timer);
        if (this.proc === proc) this.proc = null;
        reject(e);
      });
      proc.on('exit', (code) => {
        clearTimeout(timer);
        if (this.proc === proc) this.proc = null;
        // No-op if we already resolved.
        const reason = output.split('\n').reverse().find((l) => /error/i.test(l)) || `exit code ${code}`;
        reject(new Error(`streamlink: ${reason.trim()}`));
      });
    });
  }

  /** Stops the running stream, if any, and resolves once it's gone. */
  async close() {
    if (this.workerServing && this.worker) {
      this.workerServing = false;
      try {
        await this.#ask({ cmd: 'close' }, 5000);
      } catch (e) {
        this.log.warn('Twitch worker did not close the stream:', e.message);
      }
    }
    const proc = this.proc;
    this.proc = null;
    if (!proc || proc.pid === undefined || proc.exitCode !== null || proc.signalCode !== null) return;
    await new Promise((resolve) => {
      const kill = setTimeout(() => proc.kill('SIGKILL'), 3000);
      proc.once('exit', () => { clearTimeout(kill); resolve(); });
      proc.kill();
    });
  }
}
