import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import type { Browser } from "playwright";
import { chromium } from "playwright";
import type { Manifest } from "./types.ts";

export interface ShotResult {
  url: string;
  file: string;
}

export interface ShotOptions {
  baseUrl: string;
  manifest: Manifest;
  outDir: string;
  timeoutMs: number;
}

export function shotName(routeUrl: string): string {
  let trimmed = routeUrl.replace(/^\/+|\/+$/g, "");
  if (trimmed === "") {
    return "index";
  }
  return trimmed.replace(/\//g, "-");
}

function screenshotNames(urls: string[]): Map<string, string> {
  const taken = new Set(urls.map(shotName));
  const nextSuffix = new Map<string, number>();
  const names = new Map<string, string>();
  for (const url of [...urls].sort()) {
    const base = shotName(url);
    let suffix = nextSuffix.get(base);
    if (suffix === undefined) {
      names.set(url, base);
      nextSuffix.set(base, 2);
      continue;
    }
    while (taken.has(`${base}-${suffix}`)) {
      suffix++;
    }
    const available = `${base}-${suffix}`;
    taken.add(available);
    names.set(url, available);
    nextSuffix.set(base, suffix + 1);
  }
  return names;
}

export async function screenshotSite(opts: ShotOptions): Promise<ShotResult[]> {
  const names = screenshotNames(opts.manifest.routes.map((route) => route.url));
  await mkdir(opts.outDir, { recursive: true });
  let browser = await chromium.launch({ headless: true });
  let results: ShotResult[] = [];
  try {
    for (const route of opts.manifest.routes) {
      const name = names.get(route.url);
      if (name === undefined) {
        throw new Error(`No screenshot name for route ${route.url}`);
      }
      results.push(await shotPage(browser, opts, route.url, name));
    }
  } finally {
    await browser.close();
  }
  results.sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));
  return results;
}

async function shotPage(
  browser: Browser,
  opts: ShotOptions,
  routeUrl: string,
  name: string,
): Promise<ShotResult> {
  let url = `${opts.baseUrl}${routeUrl}`;
  let file = join(opts.outDir, `${name}.png`);
  let page = await browser.newPage();
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: opts.timeoutMs });
  let hasMath = (await page.locator("span.math, mjx-container").count()) > 0;
  if (hasMath) {
    await page.waitForTimeout(2000);
  }
  await page.screenshot({ path: file, fullPage: true });
  await page.close();
  return { url: routeUrl, file };
}
