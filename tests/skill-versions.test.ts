import { expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const git = (...args: string[]) => {
  const run = Bun.spawnSync(["git", ...args], { cwd: root });
  return { ok: run.exitCode === 0, out: run.stdout.toString() };
};

// A node keeps an installed skill's version and refuses other content under the same one, so an
// update to a listing whose changed skill kept its version fails. This needs the release tags: CI
// fetches them, and a clone without them fails here instead of passing unchecked.
test("a skill that changed since a release has a new version", () => {
  const tags = git("tag", "-l", "*-v*").out.split("\n").filter(Boolean);
  expect(tags.length).toBeGreaterThan(0);
  const kept: string[] = [];
  let compared = 0;
  for (const tag of tags) {
    const skills = `listings/${tag.replace(/-v[\d.]+$/, "")}/skills`;
    if (!existsSync(join(root, skills))) continue;
    const changed = new Set(git("diff", "--name-only", tag, "--", skills).out.split("\n").map((f) => f.split("/")[3]));
    for (const skill of readdirSync(join(root, skills))) {
      const manifest = `${skills}/${skill}/manifest.json`;
      if (!existsSync(join(root, manifest))) continue;
      compared++;
      if (!changed.has(skill)) continue;
      const then = git("show", `${tag}:${manifest}`);
      if (!then.ok) continue;
      const now = JSON.stringify(JSON.parse(readFileSync(join(root, manifest), "utf8")).version);
      if (JSON.stringify(JSON.parse(then.out).version) === now) kept.push(`${skill} differs from ${tag} and is still ${now}`);
    }
  }
  expect(compared).toBeGreaterThan(0);
  expect(kept).toEqual([]);
}, 60_000);
