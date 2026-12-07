import type { FlowData } from "./flow-data";

/**
 * The dependency-audit case study: one fixed project, checked by pnpm audit, by Trivy on the repo and
 * by Trivy on the image. Every line is real: pnpm 12.8.1 and npm 11.19.0 on Windows, node:24-alpine
 * images built with Docker Desktop, Trivy 0.75.0 with its database of 7 December 2026. Build output
 * loses its "#8 5.8" step prefixes; lines starting with "#" are notes.
 */

export const AUDIT: FlowData = {
  title: "One fix, three checks",
  sub: "pnpm 12.8.1 · npm 11.19.0 in node:24-alpine · Trivy 0.75.0, database of 7 Dec 2026 · output shortened",
  logTitle: "What the tools said",
  actors: [
    { id: "repo", label: "Your repo", sub: "package.json · pnpm-lock.yaml", icon: "terminal" },
    { id: "registry", label: "npm registry", sub: "GitHub's advisories", icon: "registry" },
    { id: "build", label: "Docker build", sub: "RUN npm install", icon: "daemon" },
    { id: "image", label: "The image", sub: "node:24-alpine + your app", icon: "container" },
    { id: "trivy", label: "Trivy", sub: "its own database", icon: "scanner" },
  ],
  scenarios: [
    {
      id: "pnpm",
      label: "pnpm audit",
      intro:
        "Both fixes are in: an override in `pnpm-workspace.yaml` moves uuid to 11.1.1, and xlsx now comes from SheetJS's own site. On the laptop, `pnpm audit` checks the project.",
      steps: [
        {
          title: "pnpm reads the lockfile, not your code",
          caption:
            "`pnpm audit` doesn't run your code or read it. It reads `pnpm-lock.yaml`: every package in the tree, each with one exact version. The override is written in the lockfile too, so it already says uuid 11.1.1.",
          badges: { repo: { text: "uuid 11.1.1 · xlsx 0.20.3", tone: "ok" } },
          log: ["$ pnpm audit", "# pnpm-lock.yaml: overrides: uuid@<11.1.1: ^11.1.1"],
        },
        {
          title: "It asks the registry about every version",
          caption:
            "pnpm sends the registry the name and version of every package. The registry checks them against GitHub's advisory database and sends back each advisory that matches a version you have.",
          msgs: [{ from: "repo", to: "registry", label: "every package name + version" }],
          log: ["# pnpm docs: pnpm audit queries the registry's /-/npm/v1/security/advisories/bulk endpoint"],
        },
        {
          title: "No advisory matches",
          caption: "No advisory covers uuid 11.1.1 or xlsx 0.20.3, so the answer is empty and pnpm exits with 0. For the lockfile, that's true.",
          msgs: [{ from: "registry", to: "repo", label: "no matching advisories", tone: "ok" }],
          log: ["No known vulnerabilities found", "# exit code 0"],
          result: { ok: true, text: "pnpm audit: No known vulnerabilities found" },
        },
      ],
    },
    {
      id: "fs",
      label: "Trivy on the repo",
      intro:
        "Trivy can scan the repository instead of the image, with `trivy fs`. It reads the same lockfile pnpm reads, and checks it against its own database.",
      steps: [
        {
          title: "Trivy looks for lockfiles",
          caption: "In a folder, Trivy reads the files package managers write. Here it finds one: `pnpm-lock.yaml`.",
          msgs: [{ from: "trivy", to: "repo", label: "read pnpm-lock.yaml" }],
          log: ["[pnpm] Detecting vulnerabilities...", "# Number of language-specific files num=1"],
        },
        {
          title: "Same file, same answer",
          caption:
            "Trivy's database isn't GitHub's, but on this lockfile they agree: nothing to report. Before the two fixes, this same scan found 3 problems, just as pnpm did.",
          msgs: [{ from: "repo", to: "trivy", label: "uuid 11.1.1 · xlsx 0.20.3", tone: "ok" }],
          log: ["pnpm-lock.yaml │ pnpm │ 0", "# before the fixes: Total: 3 (UNKNOWN: 0, LOW: 0, MEDIUM: 1, HIGH: 2, CRITICAL: 0)"],
          result: { ok: true, text: "trivy fs: 0 findings" },
        },
        {
          title: "Unless an old package-lock.json is still there",
          caption:
            "If a `package-lock.json` is still in the repo, Trivy reads that as well. Nothing updates it any more, so it still says uuid 8.3.2 and xlsx 0.18.5.",
          msgs: [
            { from: "trivy", to: "repo", label: "read package-lock.json too" },
            { from: "repo", to: "trivy", label: "uuid 8.3.2 · xlsx 0.18.5", tone: "bad" },
          ],
          log: ["package-lock.json │ npm  │ 3", "pnpm-lock.yaml    │ pnpm │ 0"],
          result: { ok: false, text: "a leftover lockfile: 3 findings" },
        },
      ],
    },
    {
      id: "image",
      label: "Trivy on the image",
      intro: "Most pipelines scan what they ship: the image. Our Dockerfile installs with npm, as a lot of Dockerfiles do.",
      steps: [
        {
          title: "The build installs with npm",
          caption:
            "The Dockerfile copies `package.json` and runs `npm install`. npm takes its settings from `package.json`. The override lives in `pnpm-workspace.yaml`, a file npm never opens.",
          msgs: [{ from: "repo", to: "build", label: "package.json, no override in it" }],
          badges: { build: { text: "pnpm's override: not read", tone: "warn" } },
          log: ["RUN npm install --omit=dev"],
        },
        {
          title: "npm follows Sequelize's range",
          caption:
            "Sequelize asks for uuid `^8.3.2`, so npm installs 8.3.2, the newest 8.x. npm even warns that it's deprecated, in a build log nobody reads.",
          msgs: [{ from: "build", to: "image", label: "node_modules/uuid: 8.3.2", tone: "bad" }],
          badges: { image: { text: "uuid 8.3.2", tone: "bad" } },
          log: [
            "npm warn deprecated uuid@8.3.2: uuid@10 and below is no longer supported.  For ESM codebases, update to uuid@latest.  For CommonJS codebases, use uuid@11 (but be aware this version will likely be deprecated in 2028).",
            "added 98 packages in 5s",
          ],
        },
        {
          title: "Trivy reads what's installed",
          caption:
            "Trivy doesn't need a lockfile here. It opens the `package.json` of every installed package: 98 in your app, and 144 inside the copy of npm that comes with the base image.",
          msgs: [{ from: "trivy", to: "image", label: "read every package.json" }],
          log: ["[node-pkg] Detecting vulnerabilities...", '# Trivy docs: "In addition, Trivy scans installed packages with package.json."'],
        },
        {
          title: "The exact package you fixed",
          caption:
            "uuid 8.3.2 matches CVE-2026-41907, the same bug as GitHub's advisory. pnpm wasn't wrong, and neither is Trivy: they checked two different installs.",
          msgs: [{ from: "image", to: "trivy", label: "uuid 8.3.2", tone: "bad" }],
          badges: { image: { text: "uuid 8.3.2", tone: "bad" } },
          log: [
            "uuid (package.json) │ CVE-2026-41907 │ MEDIUM │ fixed │ 8.3.2 │ 11.1.1, 12.0.1, 13.0.1",
            "Total: 27 (UNKNOWN: 0, LOW: 0, MEDIUM: 7, HIGH: 20, CRITICAL: 0)",
            "# --exit-code 1: exit code 1",
          ],
          result: { ok: false, text: "27 findings · exit code 1 · the pipeline stops" },
        },
      ],
    },
    {
      id: "override",
      label: "Override in package.json",
      intro: "The fix: write the same override a second time, in the file npm reads.",
      steps: [
        {
          title: "Give npm its own override",
          caption:
            "`package.json` gets an `overrides` field. pnpm ignores that field and npm ignores `pnpm-workspace.yaml`, so the project now carries both: one for each tool.",
          msgs: [{ from: "repo", to: "build", label: 'package.json: "overrides": { "uuid": "^11.1.1" }', tone: "ok" }],
          log: ['"overrides": { "uuid": "^11.1.1" }'],
        },
        {
          title: "npm installs 11.1.1",
          caption: "npm now replaces the version Sequelize asked for, just as pnpm did on the laptop.",
          msgs: [{ from: "build", to: "image", label: "node_modules/uuid: 11.1.1", tone: "ok" }],
          badges: { image: { text: "uuid 11.1.1", tone: "ok" } },
          log: ["app/node_modules/uuid/package.json │ node-pkg │ 0"],
        },
        {
          title: "26 left, and none of them are yours",
          caption:
            "Every finding left is under `usr/local/lib/node_modules/npm`: npm's own packages, which come with the node:24-alpine base image. Your app never runs them, but they're in the image, so they count.",
          msgs: [{ from: "image", to: "trivy", label: "npm's own tar · glob · minimatch", tone: "bad" }],
          log: [
            "Total: 26 (UNKNOWN: 0, LOW: 0, MEDIUM: 6, HIGH: 20, CRITICAL: 0)",
            "# from the JSON report: 21 in npm/node_modules/tar, 3 in npm/node_modules/glob, 2 in npm/node_modules/minimatch",
          ],
          result: { ok: false, text: "26 findings · exit code 1" },
        },
      ],
    },
    {
      id: "slim",
      label: "Ship without npm",
      intro: "The app needs npm to install its packages, not to run. So install in one stage, and ship a last stage that has no npm in it.",
      steps: [
        {
          title: "Install in a build stage",
          caption: "The first stage is the build from before: copy `package.json`, with its override, and run `npm install`.",
          msgs: [{ from: "repo", to: "build", label: "package.json with overrides", tone: "ok" }],
          log: ["# Dockerfile: FROM node:24-alpine AS build", "# Dockerfile: RUN npm install --omit=dev"],
        },
        {
          title: "Copy the app, leave npm behind",
          caption: "The last stage starts from the same base image, deletes npm and npx, and copies in only `/app` from the build stage.",
          msgs: [{ from: "build", to: "image", label: "/app only" }],
          badges: { image: { text: "no npm · uuid 11.1.1", tone: "ok" } },
          log: ["# Dockerfile: RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx", "# Dockerfile: COPY --from=build /app ./"],
        },
        {
          title: "Nothing left to report",
          caption: "Trivy reads the image again and finds nothing: not in Alpine's own packages, and not in any package your app installed.",
          msgs: [{ from: "image", to: "trivy", label: "uuid 11.1.1 · no npm", tone: "ok" }],
          log: ["export-service:no-npm (alpine 3.25.0) │ alpine │ 0", "app/node_modules/uuid/package.json │ node-pkg │ 0", "# exit code 0"],
          result: { ok: true, text: "0 findings · exit code 0" },
        },
      ],
    },
  ],
};
