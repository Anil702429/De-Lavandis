// Shared helpers for the backup and restore scripts: finding PostgreSQL's programs and
// running them without ever printing a password or connection string.
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

/** pg_dump, pg_restore or psql: from PG_BIN, then PATH, then the usual Windows install folder. */
export function pgTool(name) {
  const exe = process.platform === "win32" ? `${name}.exe` : name;
  if (process.env.PG_BIN) return join(process.env.PG_BIN, exe);
  const onPath = spawnSync(process.platform === "win32" ? "where" : "which", [name], { encoding: "utf8" });
  if (onPath.status === 0 && onPath.stdout.trim()) return onPath.stdout.trim().split(/\r?\n/)[0];
  if (process.platform === "win32") {
    const root = "C:\\Program Files\\PostgreSQL";
    const versions = existsSync(root) ? readdirSync(root).filter((v) => /^\d+$/.test(v)).sort((a, b) => b - a) : [];
    for (const v of versions) {
      const candidate = join(root, v, "bin", exe);
      if (existsSync(candidate)) return candidate;
    }
  }
  return exe;
}

/** Runs a PostgreSQL program. Output is returned, never echoed with the command line. */
export function run(tool, args, env = {}) {
  const result = spawnSync(pgTool(tool), args, { encoding: "utf8", env: { ...process.env, ...env }, maxBuffer: 64 * 1024 * 1024 });
  if (result.error) throw new Error(`${tool} couldn't start (${result.error.code}). Set PG_BIN to PostgreSQL's bin folder.`);
  return result;
}

/** Reads --name value flags. */
export function flags(argv, allowed) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const m = argv[i].match(/^--([a-z-]+)$/);
    if (!m || !allowed.includes(m[1])) throw new Error(`Unknown option ${argv[i]}. Options: ${allowed.map((a) => `--${a}`).join(" ")}`);
    out[m[1]] = argv[++i];
    if (out[m[1]] === undefined) throw new Error(`--${m[1]} needs a value`);
  }
  return out;
}

/** Connection flags from options or the standard PG* environment variables (never a URL). */
export function connection(opts, defaults) {
  return [
    "-h", opts.host ?? process.env.PGHOST ?? defaults.host,
    "-p", String(opts.port ?? process.env.PGPORT ?? defaults.port),
    "-U", opts.user ?? process.env.PGUSER ?? defaults.user,
  ];
}
