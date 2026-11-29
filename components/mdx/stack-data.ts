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
