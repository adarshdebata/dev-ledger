/**
 * Data for the stack players: one stack of rows per step (Dockerfile steps, image layers,
 * namespaces, storage), each with an optional badge, size bar and detail line, beside a terminal.
 * Every number and output line comes from real runs: Docker Desktop 4.94 (Engine 29.8.2,
 * containerd 2.3.6, runc 1.5.1, BuildKit 0.33.1) on a Windows laptop, 29–30 November 2026.
 */

export type StackTone = "default" | "ok" | "bad" | "warn" | "muted" | "teal";
export type StackRow = {
  /** Shown in mono; also the row's identity, so a row that stays keeps its place as steps change. */
  label: string;
  detail?: string;
  badge?: { text: string; tone?: StackTone };
  tone?: StackTone;
  /** Megabytes; draws a bar against `sizeMax`. */
  size?: number;
  sizeLabel?: string;
  /** Removed in this step: drawn struck through. */
  gone?: boolean;
};
export type StackStep = {
  title: string;
  caption: string;
  rows: StackRow[];
  /** Lines for the terminal panel. "$ " is a command, "# " a comment, "! " an error. */
  term?: string[];
  meter?: { label: string; value: number; max: number; unit: string };
  result?: { ok: boolean; text: string };
};
export type StackScenario = { id: string; label: string; intro: string; start?: StackRow[]; steps: StackStep[] };
export type StackData = {
  title: string;
  sub: string;
  rowsTitle: string;
  termTitle: string;
  /** The size that fills a whole bar, in megabytes. */
  sizeMax?: number;
  scenarios: StackScenario[];
};

/* ------------------------------------------------------------------ isolation: namespaces and cgroups */

const shared = (label: string, detail: string): StackRow => ({ label, detail, badge: { text: "shared with the host", tone: "muted" }, tone: "muted" });
const own = (label: string, detail: string): StackRow => ({ label, detail, badge: { text: "its own", tone: "teal" }, tone: "teal" });

const NS_START: StackRow[] = [
  shared("kernel", "One Linux kernel for the VM and every container in it."),
  shared("pid", "Process IDs"),
  shared("net", "Network interfaces, addresses, ports, routes"),
  shared("mnt", "The filesystem tree"),
  shared("uts + ipc", "Hostname; shared memory and message queues"),
  shared("user", "User and group IDs"),
];
const NS_PID = own("pid", "Inside: PID 1 is the container's command. From the VM: PID 494, child of the shim.");
const NS_NET = own("net", "lo 127.0.0.1, eth0@if122 172.17.0.3/16");
const NS_MNT = own("mnt", "/ is an overlay: lowerdir = image snapshots, upperdir = the writable layer");
const NS_UTS = own("uts + ipc", "hostname a21ae1f91a33, the container ID");

export const ISOLATION: StackData = {
  title: "What a container is separated from",
  sub: "alpine and node:24-alpine on Docker Desktop 4.94 (kernel 5.15.153.1-microsoft-standard-WSL2, cgroup v1)",
  rowsTitle: "What the process can see and use",
  termTitle: "Terminal",
  scenarios: [
    {
      id: "namespaces",
      label: "Namespaces",
      intro:
        "runc gives each container its own copy of most of what a process can see. Press Next to switch them on one at a time, and see the one Docker leaves shared.",
      start: NS_START,
      steps: [
        {
          title: "The kernel is never separated",
          caption:
            "Three images built on different distributions all report the same kernel: the VM's. A container brings its own files and libraries, never its own kernel. That's the first thing a VM has and a container doesn't.",
          rows: NS_START,
          term: [
            "$ docker run --rm alpine uname -r",
            "5.15.153.1-microsoft-standard-WSL2",
            "$ docker run --rm node:24-slim uname -r",
            "5.15.153.1-microsoft-standard-WSL2",
            "# but: Alpine Linux v3.24 vs Debian GNU/Linux 12 (bookworm)",
          ],
        },
        {
          title: "A PID namespace: it sees only its own processes",
          caption:
            "Inside, `ps` lists one process, numbered 1. The VM sees the same process with an ordinary number among hundreds. Two containers started side by side got PID namespaces 4026532596 and 4026532708.",
          rows: [NS_START[0], NS_PID, ...NS_START.slice(2)],
          term: ["$ docker run --rm alpine ps", "PID   USER     TIME  COMMAND", "    1 root      0:00 ps"],
        },
        {
          title: "A network namespace: its own interfaces",
          caption:
            "Its own loopback and its own `eth0` with its own address. That's why `127.0.0.1` inside a container is the container itself. The `@if122` names the other end of its virtual cable, on the host.",
          rows: [NS_START[0], NS_PID, NS_NET, ...NS_START.slice(3)],
          term: [
            "$ docker run --rm alpine ip addr",
            "1: lo: <LOOPBACK,UP,LOWER_UP>",
            "    inet 127.0.0.1/8 scope host lo",
            "2: eth0@if122: <BROADCAST,MULTICAST,UP,LOWER_UP>",
            "    inet 172.17.0.3/16 brd 172.17.255.255 scope global eth0",
          ],
        },
        {
          title: "Mount and UTS namespaces: its own files and name",
          caption:
            "Its root directory is an overlay: the image's read-only layers below, the container's writable layer on top. Its hostname is the container ID. Change either and the VM never notices.",
          rows: [NS_START[0], NS_PID, NS_NET, NS_MNT, NS_UTS, NS_START[5]],
          term: [
            "$ docker run --rm alpine hostname",
            "a21ae1f91a33",
            "$ grep ' / ' /proc/self/mountinfo",
            "… / / rw,relatime - overlay overlay rw,lowerdir=…/snapshots/768/fs:…/snapshots/486/fs,upperdir=…/snapshots/769/fs",
          ],
        },
        {
          title: "The one Docker leaves shared: users",
          caption:
            "4026531837 is the kernel's number for the very first user namespace, the host's own, and both containers had it. The map says user 0 inside is user 0 outside, for all four billion IDs: root in a container is root on the host, held back only by the limits in the last scenario.",
          rows: [
            NS_START[0],
            NS_PID,
            NS_NET,
            NS_MNT,
            NS_UTS,
            { label: "user", detail: "user:[4026531837], the host's own. uid 0 inside = uid 0 outside.", badge: { text: "shared: root is root", tone: "bad" }, tone: "bad" },
          ],
          term: ["$ docker run --rm alpine cat /proc/self/uid_map", "         0          0 4294967295", "$ docker run --rm alpine id", "uid=0(root) gid=0(root)"],
          result: { ok: false, text: "no user namespace by default" },
        },
      ],
    },
    {
      id: "memory",
      label: "Memory limit",
      intro:
        "`docker run --memory 64m --memory-swap 64m node:24-alpine`, with a script that allocates 8 MB every 50 ms. A cgroup sets the limit. Nobody tells the process.",
      steps: [
        {
          title: "The limit is a number in a cgroup file",
          caption:
            "`--memory 64m` writes 67,108,864 bytes into the container's memory cgroup. Without it, the file holds a number so large it means no limit. On cgroup v2 hosts the same setting lives in `memory.max`.",
          rows: [
            { label: "memory.limit_in_bytes", detail: "cgroup v1 file, read inside the container", badge: { text: "67108864 = 64 MiB", tone: "teal" }, tone: "teal" },
            { label: "free -m, same container", detail: "total 3835: the VM's memory, not the limit", badge: { text: "doesn't know", tone: "warn" }, tone: "warn" },
          ],
          meter: { label: "container memory", value: 0, max: 64, unit: "MiB" },
          term: [
            "$ docker run --rm --memory 64m alpine cat /sys/fs/cgroup/memory/memory.limit_in_bytes",
            "67108864",
            "$ docker run --rm --memory 64m alpine free -m",
            "              total        used        free",
            "Mem:           3835         710        1543",
          ],
        },
        {
          title: "The app allocates, unaware of the ceiling",
          caption: "Each line is another 8 MB Buffer. Nothing pushes back: no warning, no slower allocation, no error from Node.",
          rows: [
            { label: "memory.limit_in_bytes", badge: { text: "64 MiB", tone: "teal" }, tone: "teal" },
            { label: "node process", detail: "allocated 32 MB … 40 MB … 48 MB", badge: { text: "growing", tone: "warn" }, tone: "warn" },
          ],
          meter: { label: "container memory", value: 52, max: 64, unit: "MiB" },
          term: ["allocated 32 MB", "allocated 40 MB", "allocated 48 MB"],
        },
        {
          title: "The cgroup hits its limit: OOM kill",
          caption:
            "The kernel kills the process with SIGKILL. The app gets no chance to log anything; its last line is the 48 MB one. Docker records the kill in the container's state and in its event log.",
          rows: [
            { label: "memory.limit_in_bytes", badge: { text: "64 MiB", tone: "teal" }, tone: "teal" },
            { label: "node process", detail: "killed by the kernel", badge: { text: "OOMKilled", tone: "bad" }, tone: "bad" },
          ],
          meter: { label: "container memory", value: 64, max: 64, unit: "MiB" },
          term: [
            "$ docker inspect oom-a --format '{{.State.OOMKilled}} {{.State.ExitCode}}'",
            "true 137",
            "$ docker events, same container",
            "create · attach · start · oom · die exitCode=137",
          ],
          result: { ok: false, text: "OOMKilled=true · exit 137 · no error logged" },
        },
      ],
    },
    {
      id: "node",
      label: "Node in 256 MB",
      intro: "`docker run --memory 256m --cpus 1 node:24-alpine`: what Node.js believes about the box it's in, and what happens when its heap grows.",
      steps: [
        {
          title: "What Node sees",
          caption:
            "Node 24 reads the cgroup: `process.constrainedMemory()` says 256 MB. But `os.totalmem()` still reports the VM, and V8's heap limit came out at 259 MB, more than the container may use. `--cpus 1` changes nothing Node can count.",
          rows: [
            { label: "os.totalmem()", badge: { text: "3835 MB: the VM", tone: "warn" }, tone: "warn" },
            { label: "process.constrainedMemory()", badge: { text: "256 MB", tone: "teal" }, tone: "teal" },
            { label: "V8 heap limit", detail: "sized from the cgroup, yet larger than it", badge: { text: "259 MB", tone: "bad" }, tone: "bad" },
            { label: "os.availableParallelism()", detail: "--cpus is a time quota, not fewer CPUs", badge: { text: "8, with --cpus 1", tone: "warn" }, tone: "warn" },
          ],
          term: ['{"totalmem":3835,"constrainedMemory":256,"heapLimit":259,"cpus":8,"availableParallelism":8}'],
        },
        {
          title: "The heap grows; the kernel kills first",
          caption:
            "A JavaScript array keeps growing. V8 would throw at its 259 MB limit, but the whole process, heap plus everything else, reaches 256 MB first. The kernel's SIGKILL wins: no stack trace, no error.",
          rows: [
            { label: "heapUsed", badge: { text: "166 MB", tone: "warn" }, tone: "warn" },
            { label: "rss, the whole process", badge: { text: "230 MB, then killed", tone: "bad" }, tone: "bad" },
          ],
          meter: { label: "container memory", value: 256, max: 256, unit: "MiB" },
          term: ["objects 2M heapUsed 166MB rss 230MB", "$ docker inspect … --format '{{.State.OOMKilled}} {{.State.ExitCode}}'", "true 137"],
          result: { ok: false, text: "OOMKilled · exit 137 · nothing in the logs" },
        },
        {
          title: "Set the heap below the limit, and get a real error",
          caption:
            "With `--max-old-space-size=160`, V8 gives up first, with a message you can find in the logs. The exit code was 139, not the usual 134: Node was PID 1 and ignored its own abort signal, so the C library fell back to crashing. With `--init`: 134.",
          rows: [
            { label: "V8 heap limit", badge: { text: "160 MB", tone: "teal" }, tone: "teal" },
            { label: "heapUsed", badge: { text: "148 MB, then V8 stops", tone: "warn" }, tone: "warn" },
          ],
          term: [
            "! FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory",
            "$ docker inspect … --format '{{.State.OOMKilled}} {{.State.ExitCode}}'",
            "false 139",
            "# the same with --init: false 134",
          ],
          result: { ok: true, text: "a logged error instead of a silent kill" },
        },
      ],
    },
    {
      id: "root",
      label: "Root's powers",
      intro:
        "The container runs as root, in the host's user namespace. What stands between that root and the host: capabilities, seccomp and read-only kernel settings.",
      steps: [
        {
          title: "14 capabilities out of 41",
          caption:
            "Root's powers are split into separate capabilities. A default container keeps 14, such as changing file owners and binding port 80, and loses the rest, such as configuring networks, mounting filesystems and setting the clock.",
          rows: [
            {
              label: "default container",
              detail: "chown, dac_override, fowner, fsetid, kill, setgid, setuid, setpcap, net_bind_service, net_raw, sys_chroot, mknod, audit_write, setfcap",
              badge: { text: "14 capabilities", tone: "teal" },
              tone: "teal",
            },
            { label: "--privileged", badge: { text: "all 41", tone: "bad" }, tone: "bad" },
            { label: "--cap-drop ALL", badge: { text: "none", tone: "ok" }, tone: "ok" },
          ],
          term: ["$ grep CapEff /proc/self/status", "CapEff:  00000000a80425fb   # default", "CapEff:  000001ffffffffff   # --privileged", "CapEff:  0000000000000000   # --cap-drop ALL"],
        },
        {
          title: "What root can't do in a default container",
          caption:
            "Each of these ran as uid 0 and failed. Missing capabilities block most of them; the default seccomp filter blocks creating a user namespace; `/proc/sys` is mounted read-only.",
          rows: [
            { label: "ip link add dummy0 type dummy", badge: { text: "Operation not permitted", tone: "bad" }, tone: "muted" },
            { label: "mount -t tmpfs none /mnt", badge: { text: "permission denied", tone: "bad" }, tone: "muted" },
            { label: "date -s 2030-01-01", badge: { text: "Operation not permitted", tone: "bad" }, tone: "muted" },
            { label: "unshare --user sh", badge: { text: "Operation not permitted", tone: "bad" }, tone: "muted" },
            { label: "sysctl -w vm.swappiness=10", badge: { text: "Read-only file system", tone: "bad" }, tone: "muted" },
          ],
          term: [
            "ip: RTNETLINK answers: Operation not permitted",
            "mount: permission denied (are you root?)",
            "date: can't set date: Operation not permitted",
            "unshare: unshare(0x10000000): Operation not permitted",
            "sysctl: error setting key 'vm.swappiness': Read-only file system",
          ],
        },
        {
          title: "--privileged gives it all back",
          caption:
            "With every capability and no seccomp filter, root in the container can change the kernel everyone shares. Mounting the Docker socket is the same in disguise: whoever can reach it can start a privileged container. Treat both as handing over the host.",
          rows: [
            { label: "--privileged", detail: "all 41 capabilities, every device, seccomp off", badge: { text: "root on the host", tone: "bad" }, tone: "bad" },
            { label: "-v /var/run/docker.sock:…", detail: "can start a privileged container", badge: { text: "root on the host", tone: "bad" }, tone: "bad" },
            {
              label: "--cap-drop ALL --read-only --user 1000",
              detail: "touch / → Read-only file system; chown → Operation not permitted",
              badge: { text: "much less to steal", tone: "ok" },
              tone: "ok",
            },
          ],
          term: ["$ docker run --rm --read-only alpine touch /x", "touch: /x: Read-only file system", "$ docker run --rm --cap-drop ALL alpine chown nobody /tmp", "chown: /tmp: Operation not permitted"],
          result: { ok: true, text: "drop what you don't need" },
        },
      ],
    },
  ],
};

/* ------------------------------------------------------------------ build cache */

type Mark = "cached" | "meta" | [string, StackTone];
const step = (label: string, mark: Mark, detail?: string): StackRow =>
  mark === "cached"
    ? { label, detail, badge: { text: "CACHED", tone: "teal" }, tone: "teal" }
    : mark === "meta"
      ? { label, detail, badge: { text: "settings only", tone: "muted" }, tone: "muted" }
      : { label, detail, badge: { text: mark[0], tone: mark[1] }, tone: mark[1] === "bad" ? "bad" : mark[1] === "warn" ? "warn" : "default" };

const FROM = "FROM node:24-alpine";
const WORKDIR = "WORKDIR /app";
const COPY_ALL = "COPY . .";
const COPY_PKG = "COPY package.json package-lock.json ./";
const NPM_CI = "RUN npm ci";
const CMD = 'CMD ["node", "src/server.js"]';

export const BUILD: StackData = {
  title: "Two Dockerfiles, the same edits",
  sub: "orders-api: Express 5 + pg + pino + zod, 92 packages · BuildKit 0.33.1 · docker build --progress=plain",
  rowsTitle: "Dockerfile, step by step",
  termTitle: "BuildKit output",
  scenarios: [
    {
      id: "copy-first",
      label: "COPY . . first",
      intro:
        "The Dockerfile most tutorials start with: copy the whole project, then install. Watch what one changed line in `src/server.js` does to `npm ci`.",
      steps: [
        {
          title: "First build: everything runs",
          caption: "Nothing is cached yet (we built with `--no-cache`), so every step runs. `npm ci` is the expensive one.",
          rows: [step(FROM, ["0.1 s", "default"]), step(WORKDIR, "cached"), step(COPY_ALL, ["ran 0.5 s", "default"]), step(NPM_CI, ["ran 10.5 s", "default"]), step(CMD, "meta")],
          term: ["#7 [3/4] COPY . .", "#7 DONE 0.5s", "#8 [4/4] RUN npm ci", "#8 DONE 10.5s"],
          result: { ok: true, text: "built in 23.5 s" },
        },
        {
          title: "Rebuild with nothing changed",
          caption: "Every step's key matches a stored layer, so BuildKit reuses them all. Nothing runs.",
          rows: [step(FROM, ["0.1 s", "default"]), step(WORKDIR, "cached"), step(COPY_ALL, "cached"), step(NPM_CI, "cached"), step(CMD, "meta")],
          term: ["#7 [3/4] COPY . .", "#7 CACHED", "#8 [4/4] RUN npm ci", "#8 CACHED"],
          result: { ok: true, text: "everything CACHED" },
        },
        {
          title: "Change one line of code",
          caption:
            "`COPY . .` copies every file, so its key includes `server.js`, and the key changed. Every step after a miss runs again, so `npm ci` reinstalls 92 packages that didn't change.",
          rows: [
            step(FROM, ["0.1 s", "default"]),
            step(WORKDIR, "cached"),
            step(COPY_ALL, ["ran 0.4 s", "warn"], "server.js changed: the key changed"),
            step(NPM_CI, ["ran 7.9 s", "bad"], "nothing about dependencies changed"),
            step(CMD, "meta"),
          ],
          term: ["#7 [3/4] COPY . .", "#7 DONE 0.4s", "#8 [4/4] RUN npm ci", "#8 DONE 7.9s"],
          result: { ok: false, text: "23.4 s: npm ci ran again" },
        },
        {
          title: "Touch the file without changing it",
          caption: "A new modification time, the same bytes. COPY's key is built from file contents, not timestamps, so the cache holds.",
          rows: [step(FROM, ["0.1 s", "default"]), step(WORKDIR, "cached"), step(COPY_ALL, "cached", "same content, new timestamp"), step(NPM_CI, "cached"), step(CMD, "meta")],
          term: ["$ touch src/server.js", "#7 [3/4] COPY . .", "#7 CACHED", "#8 [4/4] RUN npm ci", "#8 CACHED"],
          result: { ok: true, text: "content unchanged: CACHED" },
        },
        {
          title: "Make an empty git commit",
          caption:
            "No project file changed. But `.git` is inside the build context, and a commit rewrites files in it. `COPY . .` copies those too, so its key changes, and `npm ci` runs again.",
          rows: [
            step(FROM, ["0.1 s", "default"]),
            step(WORKDIR, "cached"),
            step(COPY_ALL, ["ran 0.5 s", "warn"], ".git changed"),
            step(NPM_CI, ["ran 9.9 s", "bad"]),
            step(CMD, "meta"),
          ],
          term: ['$ git commit --allow-empty -m "docs: fix a typo in the README"', "#7 [3/4] COPY . .", "#7 DONE 0.5s", "#8 [4/4] RUN npm ci", "#8 DONE 9.9s"],
          result: { ok: false, text: "a commit rebuilt the dependencies" },
        },
      ],
    },
    {
      id: "deps-first",
      label: "package.json first",
      intro: "The same app, with the files that decide dependencies copied on their own, before `npm ci`, and the code copied after it.",
      steps: [
        {
          title: "First build: everything runs",
          caption: "Same work as before, split differently: the lockfile and package.json first, then `npm ci`, then the rest of the project.",
          rows: [step(FROM, ["0.3 s", "default"]), step(WORKDIR, "cached"), step(COPY_PKG, ["ran 0.7 s", "default"]), step(NPM_CI, ["ran 17.1 s", "default"]), step(COPY_ALL, ["ran 0.4 s", "default"]), step(CMD, "meta")],
          term: ["#7 [3/5] COPY package.json package-lock.json ./", "#7 DONE 0.7s", "#8 [4/5] RUN npm ci", "#8 DONE 17.1s", "#9 [5/5] COPY . .", "#9 DONE 0.4s"],
        },
        {
          title: "Change one line of code",
          caption:
            "The two dependency files didn't change, so their COPY is cached, and so is `npm ci` after it. Only the last COPY sees the new `server.js`.",
          rows: [
            step(FROM, ["0.1 s", "default"]),
            step(WORKDIR, "cached"),
            step(COPY_PKG, "cached"),
            step(NPM_CI, "cached", "skipped: its inputs didn't change"),
            step(COPY_ALL, ["ran 0.5 s", "warn"], "server.js changed"),
            step(CMD, "meta"),
          ],
          term: ["#7 [3/5] COPY package.json package-lock.json ./", "#7 CACHED", "#8 [4/5] RUN npm ci", "#8 CACHED", "#9 [5/5] COPY . .", "#9 DONE 0.5s"],
          result: { ok: true, text: "9.3 s: only the code was copied" },
        },
        {
          title: "Add a dependency",
          caption: "Now package.json and the lockfile changed, so `npm ci` has to run, and should. The cache saves work that's still valid, nothing more.",
          rows: [
            step(FROM, ["0.1 s", "default"]),
            step(WORKDIR, "cached"),
            step(COPY_PKG, ["ran 0.2 s", "warn"], "lockfile changed"),
            step(NPM_CI, ["ran 16.1 s", "default"], "needed this time"),
            step(COPY_ALL, ["ran 0.4 s", "default"]),
            step(CMD, "meta"),
          ],
          term: ["$ npm install ms@2", "#7 [3/5] COPY package.json package-lock.json ./", "#7 DONE 0.2s", "#8 [4/5] RUN npm ci", "#8 DONE 16.1s"],
          result: { ok: true, text: "26.0 s: a real change, a real install" },
        },
        {
          title: "Add a dependency, with a cache mount",
          caption:
            "`RUN --mount=type=cache,target=/root/.npm npm ci` keeps npm's download cache between builds without putting it in the image. The install still runs, but reuses every package it downloaded before.",
          rows: [
            step(FROM, ["0.1 s", "default"]),
            step(WORKDIR, "cached"),
            step(COPY_PKG, "cached"),
            step("RUN --mount=type=cache,target=/root/.npm npm ci", ["ran 5.1 s", "ok"], "downloads reused from earlier builds"),
            step(COPY_ALL, ["ran 0.2 s", "default"]),
            step(CMD, "meta"),
          ],
          term: ["#8 [stage-0 4/5] RUN --mount=type=cache,target=/root/.npm npm ci", "#8 DONE 5.1s"],
          result: { ok: true, text: "npm ci: 16.1 s → 5.1 s" },
        },
      ],
    },
    {
      id: "busters",
      label: "Hidden cache busters",
      intro: "Three ways a cache misses, or hits, when you don't expect it to.",
      steps: [
        {
          title: "An ARG at the top of the file",
          caption:
            "`ARG GIT_SHA` declared before `npm ci`, and CI passes a new commit hash every build. Every RUN after an ARG gets it as an environment variable, so a new value is a new key: `npm ci` ran again although it never reads `GIT_SHA`. The COPY above it stayed cached.",
          rows: [
            step(FROM, ["0.1 s", "default"]),
            step("ARG GIT_SHA", "meta", "value changed from c3 to d4"),
            step(WORKDIR, "cached"),
            step(COPY_PKG, "cached"),
            step(NPM_CI, ["ran 8.6 s", "bad"], "doesn't use GIT_SHA, ran anyway"),
            step(COPY_ALL, ["ran 0.3 s", "default"]),
          ],
          term: ["$ docker build --build-arg GIT_SHA=d4 .", "#7 [3/5] COPY package.json package-lock.json ./", "#7 CACHED", "#8 [4/5] RUN npm ci", "#8 DONE 8.6s"],
          result: { ok: false, text: "move the ARG down to where it's used" },
        },
        {
          title: "A RUN is cached by its text, not its result",
          caption:
            "`RUN date -u > /built-at` ran once. Rebuilt a minute later, the image still says the first time: the instruction's text and parent didn't change, so its output wasn't recomputed. Same for `apt-get update`: cached forever, with an ever older package list.",
          rows: [step("FROM alpine", ["0.1 s", "default"]), step("RUN date -u > /built-at", "cached", "the command never ran again")],
          term: ["$ docker run --rm datedemo", "Sun Nov 29 21:53:10 UTC 2026", "# rebuilt at 21:54:22, run again:", "Sun Nov 29 21:53:10 UTC 2026"],
          result: { ok: false, text: "the build is a minute newer; the file isn't" },
        },
        {
          title: "No .dockerignore",
          caption:
            "Without it, the build context includes the project's own `node_modules`, built on Windows for Windows. 10.30 MB took 8.3 seconds to send, and every change in it invalidates `COPY . .`.",
          rows: [
            step("build context, no .dockerignore", ["10.30 MB, 8.3 s", "bad"], "node_modules from the host included"),
            step("build context, .dockerignore: node_modules, .git", ["45.18 kB", "ok"]),
          ],
          term: ["#5 transferring context: 10.30MB 8.3s done", "# with .dockerignore:", "#4 transferring context: 45.18kB 0.1s done"],
          result: { ok: true, text: "ignore what the image shouldn't see" },
        },
      ],
    },
  ],
};

/* ------------------------------------------------------------------ image size */

const layer = (label: string, size: number, tone: StackTone = "default", detail?: string, badge?: StackRow["badge"]): StackRow => ({
  label,
  size,
  sizeLabel: size >= 1 ? `${size} MB` : `${Math.round(size * 1000)} kB`,
  tone,
  detail,
  badge,
});

const APP_NAIVE = [
  layer("COPY . .", 0.1),
  layer("RUN npm install", 56.3, "warn", "node_modules 43 MB, with TypeScript and @types; npm's cache 9.1 MB"),
  layer("RUN npm run build", 1.41, "default", "the compiled app itself: dist/ is 8 kB"),
];
const NODE24 = [
  layer("Debian 12 bookworm", 133, "muted"),
  layer("apt: curl, ca-certificates, …", 51.5, "muted"),
  layer("apt: git and other version-control tools", 194, "warn"),
  layer("apt: gcc, g++, make, python3, dev libraries", 619, "bad", "a whole C toolchain, for compiling native modules"),
  layer("Node.js 24", 218, "muted"),
  layer("Yarn", 5.41, "muted"),
];
const SLIM = [layer("Debian 12 bookworm (slim)", 85.3, "muted"), layer("Node.js 24", 156, "muted"), layer("Yarn", 7.33, "muted")];
const PROD = [layer("COPY --from=prod-deps node_modules", 16.7, "teal", "production dependencies only"), layer("COPY --from=build dist", 0.016, "teal")];

export const DIET: StackData = {
  title: "One app, six images",
  sub: "orders-api in TypeScript: Express 5, pg, pino, zod · sizes from docker history (unpacked)",
  rowsTitle: "Layers, largest bar = 650 MB",
  termTitle: "Terminal",
  sizeMax: 650,
  scenarios: [
    {
      id: "builds",
      label: "Six builds",
      intro: "The same 8 kB of compiled JavaScript, packaged six ways. Press Next to go from the Dockerfile most of us write first to one with nothing left to remove.",
      steps: [
        {
          title: "FROM node:24, npm install, build",
          caption:
            "The full `node:24` image is built for compiling things: 619 MB of C compilers and libraries, 194 MB of version-control tools. Our app adds 58 MB, mostly dependencies we only needed to build it. 1,278 MB of files to run 8 kB of code.",
          rows: [...NODE24, ...APP_NAIVE],
          meter: { label: "files in the image", value: 1278, max: 1278, unit: "MB" },
          term: ["$ docker image ls sizedemo:1-naive", "IMAGE              DISK USAGE   CONTENT SIZE", "sizedemo:1-naive        1.7GB          425MB", "$ docker run --rm sizedemo:1-naive which gcc make python3 git", "/usr/bin/gcc", "/usr/bin/make", "/usr/bin/python3", "/usr/bin/git"],
        },
        {
          title: "Delete things in a later step",
          caption:
            "We added `RUN rm -rf /root/.npm node_modules/typescript`. The image got 17 kB bigger. Layers only ever add: the new layer holds markers saying \"these files are deleted\", while the bytes stay in the 56.3 MB layer below, and still ship.",
          rows: [...NODE24, ...APP_NAIVE, layer("RUN rm -rf /root/.npm node_modules/typescript", 0.016, "bad", "whiteout markers only", { text: "+16.4 kB", tone: "bad" })],
          meter: { label: "files in the image", value: 1278, max: 1278, unit: "MB" },
          term: ["$ docker history sizedemo:2-delete-later", "16.4kB   RUN … rm -rf /root/.npm node_modules/typescript", "1.41MB   RUN … npm run build", "56.3MB   RUN … npm install", "# inspect Size: 1,703,862,183 → 1,703,879,246 bytes"],
          result: { ok: false, text: "17 kB bigger, not smaller" },
        },
        {
          title: "A slim base",
          caption:
            "`node:24-slim` is Debian with Node.js and nothing for building: 88 OS packages instead of 413. Same single-stage Dockerfile, a quarter of the size. The dev dependencies still ship.",
          rows: [...SLIM, layer("COPY package.json package-lock.json ./", 0.06), layer("RUN npm ci", 56.3, "warn", "dev dependencies included"), layer("COPY . .", 0.05), layer("RUN npm run build", 1.41)],
          meter: { label: "files in the image", value: 306, max: 1278, unit: "MB" },
          term: ["$ docker image ls sizedemo:3-slim", "sizedemo:3-slim          403MB         96.2MB"],
        },
        {
          title: "Multi-stage: ship only what runs",
          caption:
            "Build in one stage, install production dependencies in another, and copy only `dist/` and the production `node_modules` into a clean final stage. TypeScript, the @types packages and npm's cache never reach it: 16.7 MB of dependencies instead of 56.3.",
          rows: [...SLIM, ...PROD],
          meter: { label: "files in the image", value: 265, max: 1278, unit: "MB" },
          term: ["$ docker image ls sizedemo:4-multistage", "sizedemo:4-multistage    349MB         82.9MB", "$ docker run --rm sizedemo:4-multistage du -sh /app/node_modules", "16M	/app/node_modules"],
        },
        {
          title: "The same, on Alpine",
          caption: "Alpine's base is 9 MB. Node.js itself is now most of the image: 167 MB of the 197. From here, the app can't get much smaller than its runtime.",
          rows: [layer("Alpine 3.24 (minirootfs)", 9.09, "muted"), layer("Node.js 24", 167, "muted"), layer("Yarn", 5.48, "muted"), ...PROD],
          meter: { label: "files in the image", value: 197, max: 1278, unit: "MB" },
          term: ["$ docker image ls sizedemo:5-alpine", "sizedemo:5-alpine        263MB         64.6MB"],
        },
        {
          title: "Distroless: no shell at all",
          caption:
            "Node.js, the C libraries it links to, certificates and time zones: 14 packages, no shell, no package manager. The smallest of the six, and nothing for an attacker, or you, to type into.",
          rows: [layer("Debian 13 libraries: libc6, libssl3, libstdc++6, tzdata, …", 32, "muted", "14 packages in all"), layer("Node.js 24", 127, "muted"), ...PROD],
          meter: { label: "files in the image", value: 176, max: 1278, unit: "MB" },
          term: ["$ docker image ls sizedemo:6-distroless", "sizedemo:6-distroless    234MB         57.6MB", "$ docker exec dl-app sh", "! OCI runtime exec failed: exec failed: unable to start container process: exec: \"sh\": executable file not found in $PATH"],
          result: { ok: true, text: "1,278 MB → 176 MB of files" },
        },
      ],
    },
    {
      id: "three",
      label: "Three sizes",
      intro: "`docker image ls` shows two columns, and the files inside the image are a third number. Which one is \"the size\" depends on what you're paying for.",
      steps: [
        {
          title: "The naive image",
          caption:
            "1,278 MB of files is what a container sees. 425 MB is what a registry stores and a server downloads: the layers, compressed. And Docker's containerd image store keeps both the compressed layers and the unpacked files, so DISK USAGE is the two added together.",
          rows: [
            layer("files in the image (unpacked)", 1278, "warn", "the sum of docker history's sizes"),
            layer("CONTENT SIZE: download, compressed", 425, "default", "what pull and push move"),
            layer("DISK USAGE: both together", 1703, "bad", "1,278 + 425, on the containerd image store"),
          ],
          term: ["$ docker image ls sizedemo:1-naive", "IMAGE              DISK USAGE   CONTENT SIZE", "sizedemo:1-naive        1.7GB          425MB"],
        },
        {
          title: "The distroless image",
          caption: "Every number shrinks together. The download is what your deploys and autoscaling wait for: 425 MB versus 57.6 MB, on every new server.",
          rows: [
            layer("files in the image (unpacked)", 176, "teal"),
            layer("CONTENT SIZE: download, compressed", 57.6, "teal"),
            layer("DISK USAGE: both together", 234, "teal"),
          ],
          term: ["$ docker image ls sizedemo:6-distroless", "sizedemo:6-distroless    234MB         57.6MB"],
          result: { ok: true, text: "download: 425 MB → 57.6 MB" },
        },
      ],
    },
  ],
};

/* ------------------------------------------------------------------ container data */

const ro = (label: string, detail?: string): StackRow => ({ label, detail, badge: { text: "read-only", tone: "muted" }, tone: "muted" });
const ANON = "volume 84eabf7739c5…c6c2";

export const DATA: StackData = {
  title: "Where a container's files live",
  sub: "alpine, postgres:18-alpine (PostgreSQL 18.7) and a Node.js app on Docker Desktop 4.94",
  rowsTitle: "Storage, top to bottom",
  termTitle: "Terminal",
  sizeMax: 65,
  scenarios: [
    {
      id: "layer",
      label: "Writable layer",
      intro: "A container writes a file into its own filesystem. Where does it go, and what does it survive?",
      steps: [
        {
          title: "Writes land in the writable layer",
          caption:
            "The image's layers are read-only. The container's changes go into a thin layer of its own on top: `docker diff` lists them, `A` for added. Here, 8.19 kB on top of a 9.12 MB image.",
          rows: [{ label: "writable layer", detail: "A /orders.txt", badge: { text: "8.19 kB", tone: "teal" }, tone: "teal" }, ro("alpine image layer", "9.12 MB, shared by every alpine container")],
          term: ['$ docker exec notes sh -c \'echo "order 1042: paid" > /orders.txt\'', "$ docker diff notes", "A /orders.txt", "$ docker ps -s", "notes     8.19kB (virtual 9.12MB)"],
        },
        {
          title: "Stop and start: still there",
          caption: "Stopping a container stops its process. Its writable layer stays on disk, so the file is waiting when it starts again.",
          rows: [{ label: "writable layer", detail: "A /orders.txt", badge: { text: "kept", tone: "ok" }, tone: "ok" }, ro("alpine image layer")],
          term: ["$ docker stop notes && docker start notes", "$ docker exec notes cat /orders.txt", "order 1042: paid"],
        },
        {
          title: "docker rm: the layer goes with the container",
          caption:
            "Removing the container deletes its writable layer. A new container from the same image starts with an empty one, because the image never changed.",
          rows: [{ label: "writable layer", detail: "deleted with the container", gone: true, tone: "bad", badge: { text: "gone", tone: "bad" } }, ro("alpine image layer", "unchanged")],
          term: ["$ docker rm -f notes", "$ docker run --rm alpine cat /orders.txt", "! cat: can't open '/orders.txt': No such file or directory"],
          result: { ok: false, text: "container data lives and dies with the container" },
        },
      ],
    },
    {
      id: "postgres",
      label: "Postgres, no -v",
      intro: "`docker run -d --name pg1 -e POSTGRES_PASSWORD=secret postgres:18-alpine`. No volume flag. Then a row, a `docker rm -f`, and a new container.",
      steps: [
        {
          title: "Docker created a volume anyway",
          caption:
            "The postgres image declares `VOLUME /var/lib/postgresql`. Without `-v`, Docker creates an anonymous volume there, named with 64 random hex characters, outside the container's layers.",
          rows: [{ label: "writable layer", badge: { text: "pg1", tone: "default" } }, { label: ANON, detail: "mounted at /var/lib/postgresql", badge: { text: "anonymous", tone: "warn" }, tone: "warn" }, ro("postgres:18-alpine layers")],
          term: ["$ docker inspect pg1 --format '{{range .Mounts}}type={{.Type}} name={{.Name}} dest={{.Destination}}{{end}}'", "type=volume name=84eabf7739c5b7c625a3e4ee8b473d35aa22b146aae0c0a1f3dd1d81a807c6c2 dest=/var/lib/postgresql"],
        },
        {
          title: "Write a row, then remove the container",
          caption: "The row is written to the volume, not the writable layer. `docker rm -f pg1` deletes the container and its layer, and leaves the volume, now attached to nothing.",
          rows: [
            { label: "writable layer", detail: "pg1 removed", gone: true, tone: "bad", badge: { text: "gone", tone: "bad" } },
            { label: ANON, detail: "orders: (1042, 499)", badge: { text: "still on disk", tone: "ok" }, tone: "ok" },
          ],
          term: ["INSERT 0 1", "$ docker rm -f pg1", "$ docker volume ls", "local     84eabf7739c5b7c625a3e4ee8b473d35aa22b146aae0c0a1f3dd1d81a807c6c2"],
        },
        {
          title: "A new container gets a new, empty volume",
          caption: "Same command, new container, new anonymous volume. The database starts empty, and it looks exactly like data loss.",
          rows: [
            { label: "writable layer", badge: { text: "pg2", tone: "default" } },
            { label: "a new anonymous volume", detail: "empty database", badge: { text: "anonymous", tone: "warn" }, tone: "warn" },
            { label: ANON, detail: "orphaned, nobody mounts it", badge: { text: "dangling", tone: "muted" }, tone: "muted" },
          ],
          term: ["$ docker exec pg2 psql -U postgres -c 'select * from orders'", '! ERROR:  relation "orders" does not exist'],
          result: { ok: false, text: "not lost: orphaned" },
        },
        {
          title: "Mount the orphan by name: the row is back",
          caption: "Point a new container at the old volume's name, and the data is there. A named volume, `-v pgdata:/var/lib/postgresql`, makes this the normal case instead of a rescue.",
          rows: [{ label: "writable layer", badge: { text: "pg3", tone: "default" } }, { label: ANON, detail: "-v 84eabf77…:/var/lib/postgresql", badge: { text: "reattached", tone: "ok" }, tone: "ok" }],
          term: ["$ docker exec pg3 psql -U postgres -c 'select * from orders'", "  id  | amount", "------+--------", " 1042 |    499"],
          result: { ok: true, text: "name your volumes" },
        },
      ],
    },
    {
      id: "bind",
      label: "Bind mount",
      intro: "An image built with `RUN npm ci` has 92 packages in `/app/node_modules`. For live reloading, you mount your project folder over `/app`.",
      steps: [
        {
          title: "The image has node_modules",
          caption: "Built by the Dockerfile, inside the image: `/app/src`, `/app/package.json`, and `/app/node_modules` with 92 packages.",
          rows: [ro("image: /app/node_modules", "92 packages from npm ci"), ro("image: /app/src, package.json")],
          term: ["$ docker run --rm cachedemo:deps-first ls /app/node_modules | wc -l", "92"],
        },
        {
          title: "Mount your folder over /app",
          caption:
            "A bind mount covers the whole path. Everything the image had under `/app` is hidden, including `node_modules`, because your folder doesn't have one.",
          rows: [
            { label: "bind mount: your folder → /app", detail: "src, package.json, no node_modules", badge: { text: "covers /app", tone: "warn" }, tone: "warn" },
            { label: "image: /app/node_modules", detail: "hidden under the mount", gone: true, tone: "bad", badge: { text: "hidden", tone: "bad" } },
          ],
          term: ['$ docker run --rm -v "$PWD":/app cachedemo:deps-first', "! Error: Cannot find module 'express'", "Require stack:", "- /app/src/server.js"],
          result: { ok: false, text: "MODULE_NOT_FOUND" },
        },
        {
          title: "Add an anonymous volume at /app/node_modules",
          caption:
            "A more specific mount wins over the folder mount. A new volume mounted where the image has files is filled with the image's copy first, so the 92 packages come back, and your code still reloads from your folder.",
          rows: [
            { label: "volume 1d756571233d… → /app/node_modules", detail: "filled from the image on first use", badge: { text: "92 packages", tone: "ok" }, tone: "ok" },
            { label: "bind mount: your folder → /app", badge: { text: "your code", tone: "teal" }, tone: "teal" },
          ],
          term: ['$ docker run -d -v "$PWD":/app -v /app/node_modules cachedemo:deps-first', "listening on 3000"],
          result: { ok: true, text: "code from your folder, packages from the image" },
        },
      ],
    },
    {
      id: "speed",
      label: "Speed",
      intro: "The same `npm ci` (92 packages, 1,965 files) in three places, twice each, on Docker Desktop for Windows.",
      steps: [
        {
          title: "Bind mount, named volume, container filesystem",
          caption:
            "A bind mount of a Windows folder crosses from the Linux VM to Windows for every file. Volumes and the container's own layer stay inside the VM. The numbers were noisy, the order never changed.",
          rows: [
            { label: "bind mount of a Windows folder", size: 62.1, sizeLabel: "62.1 s · 28.4 s", tone: "bad" },
            { label: "named volume", size: 17.1, sizeLabel: "9.4 s · 17.1 s", tone: "teal" },
            { label: "container's own filesystem", size: 9.3, sizeLabel: "9.3 s · 8.1 s", tone: "teal" },
          ],
          term: ["== round 1", "bind mount:  npm ci: 62084 ms (1965 files written)", "volume:      npm ci: 9436 ms", "container:   npm ci: 9348 ms", "== round 2", "bind mount:  npm ci: 28430 ms", "volume:      npm ci: 17118 ms", "container:   npm ci: 8095 ms"],
          result: { ok: false, text: "the bind mount was slowest in both rounds" },
        },
      ],
    },
  ],
};
