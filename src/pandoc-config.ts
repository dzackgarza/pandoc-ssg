import { createHash } from "node:crypto";
import { lstat, readFile, readlink } from "node:fs/promises";
import { join } from "node:path";
import { BuildError } from "./errors.ts";

export interface PandocConfigStatus {
  version: string | null;
  knownGood: string | null;
  drift: { aheadBy: number } | null;
}

async function git(cwd: string, args: string[], raw = false): Promise<{ ok: boolean; out: string }> {
  let proc = Bun.spawn(["git", "-C", cwd, ...args], { stdout: "pipe", stderr: "inherit" });
  let out = await new Response(proc.stdout).text();
  let code = await proc.exited;
  return { ok: code === 0, out: raw ? out : out.trim() };
}

async function isGitWorktreeRoot(path: string): Promise<boolean> {
  const prefix = await git(path, ["rev-parse", "--show-prefix"]);
  return prefix.ok && prefix.out === "";
}

export function knownGoodMarkerPath(contentDir: string): string {
  return join(contentDir, "..", "pandoc-config.known-good");
}

export async function resolvePandocConfigVersion(pandocHome: string): Promise<string | null> {
  if (!(await isGitWorktreeRoot(pandocHome))) {
    return null;
  }
  let described = await git(pandocHome, ["describe", "--tags", "--always", "--dirty"]);
  if (!described.ok) {
    return null;
  }
  return described.out;
}

export async function resolveCleanPandocConfigVersion(pandocHome: string): Promise<string> {
  if (!(await isGitWorktreeRoot(pandocHome))) {
    throw new BuildError("config", [], "cannot bump known-good: pandocHome is not a Git worktree root");
  }
  let status = await git(pandocHome, [
    "status",
    "--porcelain=v1",
    "--untracked-files=all",
    "--ignore-submodules=none",
  ]);
  if (!status.ok) {
    throw new BuildError(
      "config",
      [],
      "cannot bump known-good: unable to inspect pandocHome Git status",
    );
  }
  if (status.out !== "") {
    throw new BuildError(
      "config",
      [],
      "cannot bump known-good: pandocHome has uncommitted changes; commit or remove them first",
    );
  }
  let described = await git(pandocHome, ["describe", "--tags", "--always", "HEAD"]);
  if (!described.ok) {
    throw new BuildError(
      "config",
      [],
      "cannot bump known-good: pandocHome has no resolvable Git version",
    );
  }
  return described.out;
}

async function readKnownGood(contentDir: string): Promise<string | null> {
  let marker = Bun.file(knownGoodMarkerPath(contentDir));
  if (!(await marker.exists())) {
    return null;
  }
  let trimmed = (await marker.text()).trim();
  if (trimmed === "") {
    return null;
  }
  return trimmed;
}

export async function writeKnownGood(contentDir: string, version: string): Promise<string> {
  let path = knownGoodMarkerPath(contentDir);
  await Bun.write(path, `${version}\n`);
  return path;
}

async function driftAgainst(
  pandocHome: string,
  knownGood: string,
): Promise<{ aheadBy: number } | null> {
  let kg = await git(pandocHome, ["rev-parse", `${knownGood}^{commit}`]);
  if (!kg.ok) {
    return null;
  }
  let ancestor = await git(pandocHome, ["merge-base", "--is-ancestor", kg.out, "HEAD"]);
  if (!ancestor.ok) {
    return { aheadBy: -1 };
  }
  let count = await git(pandocHome, ["rev-list", "--count", `${kg.out}..HEAD`]);
  if (!count.ok) {
    return null;
  }
  return { aheadBy: Number(count.out) };
}

export async function pandocConfigStatus(
  pandocHome: string,
  contentDir: string,
): Promise<PandocConfigStatus> {
  let version = await resolvePandocConfigVersion(pandocHome);
  let knownGood = await readKnownGood(contentDir);
  let drift: { aheadBy: number } | null = null;
  if (version !== null && knownGood !== null) {
    drift = await driftAgainst(pandocHome, knownGood);
  }
  return { version, knownGood, drift };
}

export async function pandocConfigInputState(
  pandocHome: string,
): Promise<{ version: string; fingerprint: string } | null> {
  const version = await resolvePandocConfigVersion(pandocHome);
  if (version === null) {
    return null;
  }
  const [head, diff, status, untracked] = await Promise.all([
    git(pandocHome, ["rev-parse", "HEAD"]),
    git(pandocHome, ["diff", "--no-ext-diff", "--no-textconv", "--binary", "HEAD", "--"], true),
    git(
      pandocHome,
      ["status", "--porcelain=v1", "-z", "--untracked-files=all", "--ignore-submodules=none"],
      true,
    ),
    git(pandocHome, ["ls-files", "--others", "--exclude-standard", "-z"], true),
  ]);
  if (!head.ok || !diff.ok || !status.ok || !untracked.ok) {
    return null;
  }
  const hash = createHash("sha256");
  hash.update(JSON.stringify([head.out, diff.out, status.out]));
  try {
    for (const name of untracked.out.split("\0").filter(Boolean)) {
      const path = join(pandocHome, name);
      const stat = await lstat(path);
      if (!stat.isSymbolicLink() && !stat.isFile()) {
        return null;
      }
      const content = stat.isSymbolicLink() ? await readlink(path) : await readFile(path);
      hash.update(JSON.stringify([name, stat.mode, createHash("sha256").update(content).digest("hex")]));
    }
  } catch (error) {
    process.stderr.write(`pandoc-config: cannot inspect untracked inputs: ${String(error)}\n`);
    return null;
  }
  return { version, fingerprint: hash.digest("hex") };
}
