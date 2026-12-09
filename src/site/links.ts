import { resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import type { Manifest } from "../types.ts";

export interface BrokenLink {
  sourcePage: string;
  target: string;
}

interface LycheeReport {
  error_map: Record<string, Array<{ url: string }>>;
}

function sortBroken(broken: BrokenLink[]): BrokenLink[] {
  return broken.sort((a, b) => {
    if (a.sourcePage !== b.sourcePage) {
      return a.sourcePage < b.sourcePage ? -1 : 1;
    }
    if (a.target === b.target) {
      return 0;
    }
    return a.target < b.target ? -1 : 1;
  });
}

export async function checkLinks(distDir: string): Promise<BrokenLink[]> {
  let root = resolve(distDir);
  let proc = Bun.spawn(
    ["lychee", "--offline", "--format", "json", "--no-progress", "--root-dir", root, root],
    { stdout: "pipe", stderr: "pipe" },
  );
  let [out, err, exitCode] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  if (exitCode !== 0 && exitCode !== 2) {
    throw new Error(`lychee failed (exit ${exitCode}) on ${root}: ${err}`);
  }

  let report = JSON.parse(out) as LycheeReport;
  let filePrefix = pathToFileURL(root.endsWith(sep) ? root : root + sep).href;
  let broken: BrokenLink[] = Object.entries(report.error_map).flatMap(([file, links]) => {
    let sourcePage = file.startsWith(`${root}/`) ? file.slice(root.length + 1) : file;
    return links.map((link) => {
      let target = link.url.startsWith(filePrefix)
        ? `/${link.url.slice(filePrefix.length)}`
        : link.url;
      return { sourcePage, target };
    });
  });

  return sortBroken(broken);
}

export async function checkServedLinks(baseUrl: string, manifest: Manifest): Promise<BrokenLink[]> {
  let inputs = manifest.routes.map((r) => `${baseUrl}${r.url}`);
  if (inputs.length === 0) {
    return [];
  }
  let proc = Bun.spawn(
    [
      "lychee",
      "--format",
      "json",
      "--no-progress",
      "--accept",
      "200..=299,401,403,429",
      "--max-retries",
      "2",
      ...inputs,
    ],
    { stdout: "pipe", stderr: "pipe" },
  );
  let [out, err, exitCode] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  if (exitCode !== 0 && exitCode !== 2) {
    throw new Error(`lychee failed (exit ${exitCode}) on ${baseUrl}: ${err}`);
  }

  let report = JSON.parse(out) as LycheeReport;
  let broken: BrokenLink[] = Object.entries(report.error_map).flatMap(([page, links]) => {
    let sourcePage = page.startsWith(baseUrl) ? page.slice(baseUrl.length) : page;
    return links.map((link) => {
      let target = link.url.startsWith(baseUrl) ? link.url.slice(baseUrl.length) : link.url;
      return { sourcePage, target };
    });
  });
  return sortBroken(broken);
}
