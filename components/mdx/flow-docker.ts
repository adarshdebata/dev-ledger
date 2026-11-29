import type { FlowData } from "./flow-data";

/**
 * Request-flow scenarios for the Docker week. Every API call, status, log line and timing is real:
 * Docker Desktop 4.94 (Engine 29.8.2, API 1.56, containerd 2.3.6, runc 1.5.1) on a Windows laptop,
 * 29–30 November 2026. API calls were captured with a logging proxy in front of the Docker socket.
 */

/* ------------------------------------------------------------------ docker run */

const ID = "8e5ddfcef2de";

export const DOCKER_RUN: FlowData = {
  title: "One docker run, call by call",
  sub: "docker run --rm busybox echo hello from busybox",
  logTitle: "What the Engine API saw",
  actors: [
    { id: "cli", label: "docker CLI", sub: "windows/amd64", icon: "terminal" },
    { id: "dockerd", label: "dockerd", sub: "Engine 29.8.2", icon: "daemon" },
    { id: "hub", label: "Docker Hub", sub: "registry", icon: "registry" },
    { id: "runtime", label: "containerd + runc", sub: "2.3.6 · 1.5.1", icon: "service" },
    { id: "proc", label: "Your process", sub: "PID 1", icon: "container" },
  ],
  scenarios: [
    {
      id: "first",
      label: "First run",
      intro:
        "The image isn't on this machine yet. Watch which program does what: the CLI never runs anything itself, and the program that finally starts your command isn't Docker at all.",
      steps: [
        {
          title: "The CLI asks the daemon to create a container",
          caption:
            "`docker` is only a client. It turns your command into HTTP requests to the daemon, here over a Windows named pipe into Docker Desktop's Linux VM. The first request asks for a container from busybox, and the daemon doesn't have that image.",
          msgs: [
            { from: "cli", to: "dockerd", label: "POST /containers/create" },
            { from: "dockerd", to: "cli", label: "404 No such image", tone: "warn" },
          ],
          log: ["POST /v1.56/containers/create", "HTTP/1.1 404 Not Found", '{"message":"No such image: busybox:latest"}'],
        },
        {
          title: "The CLI asks for a pull, and dockerd fetches it",
          caption:
            "Only now does the pull start, as a separate API call. The daemon asks the registry for the tag's manifest, then downloads each blob it doesn't already have and checks it against its sha256 digest.",
          msgs: [
            { from: "cli", to: "dockerd", label: "POST /images/create" },
            { from: "dockerd", to: "hub", label: "manifest + blobs" },
            { from: "hub", to: "dockerd", label: "1 layer, verified", tone: "ok" },
          ],
          log: [
            "POST /v1.56/images/create?fromImage=docker.io%2Flibrary%2Fbusybox&tag=latest",
            "37bb94b0940b: Pull complete",
            "Digest: sha256:a46257e06c82ad85242d0d38077d0a52d9896389ca60a1a59d3463db586e5fa4",
            "Status: Downloaded newer image for busybox:latest",
          ],
        },
        {
          title: "Create again: a container with no process",
          caption:
            "The same create call now succeeds. The container exists, with its own settings and an empty writable layer on top of the image, but nothing is running yet. `docker create` stops exactly here, and `docker ps -a` calls this state Created.",
          msgs: [
            { from: "cli", to: "dockerd", label: "POST /containers/create" },
            { from: "dockerd", to: "runtime", label: "new container + writable layer" },
            { from: "dockerd", to: "cli", label: "201 Created", tone: "ok" },
          ],
          badges: { runtime: { text: "no process yet" } },
          log: ["POST /v1.56/containers/create", "HTTP/1.1 201 Created", `# container id ${ID}…`],
        },
        {
          title: "Attach before start, so no output is lost",
          caption:
            "Before starting anything, the CLI opens the output stream (the connection is upgraded into a raw stream, status 101) and, because of `--rm`, asks to be told when the container has been removed. Only then does it press start.",
          msgs: [
            { from: "cli", to: "dockerd", label: "POST …/attach" },
            { from: "dockerd", to: "cli", label: "101 UPGRADED", tone: "ok" },
            { from: "cli", to: "dockerd", label: "POST …/wait?condition=removed" },
          ],
          log: [`POST /v1.56/containers/${ID}…/attach?stderr=1&stdout=1&stream=1`, "HTTP/1.1 101 UPGRADED", `POST /v1.56/containers/${ID}…/wait?condition=removed`],
        },
        {
          title: "Start: runc builds the box, starts your command, and leaves",
          caption:
            "dockerd hands the start to containerd, which launches a shim, which runs runc. runc creates the namespaces and the cgroup, mounts the layers as one filesystem, and starts your command as PID 1. Then runc exits; the shim stays behind as your process's parent.",
          msgs: [
            { from: "cli", to: "dockerd", label: "POST …/start" },
            { from: "dockerd", to: "runtime", label: "start task" },
            { from: "runtime", to: "proc", label: "exec echo hello…" },
            { from: "dockerd", to: "cli", label: "204 No Content", tone: "ok" },
          ],
          badges: { runtime: { text: "runc exits · shim stays" }, proc: { text: "PID 1: echo", tone: "ok" } },
          log: [`POST /v1.56/containers/${ID}…/start`, "HTTP/1.1 204 No Content", "hello from busybox"],
        },
        {
          title: "PID 1 exits, so the container exits",
          caption:
            "echo prints its line and exits. A container lives exactly as long as its first process, so the container stops with it, `--rm` removes it, and the wait call returns to the CLI. Nothing kept running.",
          msgs: [
            { from: "proc", to: "runtime", label: "exit 0" },
            { from: "dockerd", to: "cli", label: "wait returns", tone: "ok" },
          ],
          badges: { proc: { text: "exited" } },
          result: { ok: true, text: "exit 0 · container removed" },
        },
      ],
    },
    {
      id: "exits",
      label: "Exits at once",
      intro: "`docker run --name quick2 alpine`. No error, no output, and `docker ps` is empty a second later. Nothing crashed: the command finished.",
      steps: [
        {
          title: "The image's default command starts",
          caption: "alpine's default command is `/bin/sh`. It becomes PID 1, exactly as echo did.",
          msgs: [
            { from: "cli", to: "dockerd", label: "create + start alpine" },
            { from: "runtime", to: "proc", label: "exec /bin/sh" },
          ],
          badges: { proc: { text: "PID 1: /bin/sh" } },
        },
        {
          title: "sh reads its input and finds nothing",
          caption:
            "A shell reads commands from its input. Without `-i` and `-t` there is none, so it reads end-of-input at once and exits with 0: success. The container ends with it.",
          msgs: [{ from: "proc", to: "proc", label: "stdin empty → exit 0" }],
          badges: { proc: { text: "exited (0)" } },
          log: ["$ docker run --name quick2 alpine", "$ docker ps -a", 'quick2   "/bin/sh"   Exited (0) 2 seconds ago'],
        },
        {
          title: "Keep a process in the foreground",
          caption:
            "Give the shell a terminal with `docker run -it alpine`, or run something that stays in the foreground. nginx's image runs `nginx -g \"daemon off;\"` for exactly this reason: a server that forks into the background leaves PID 1 with nothing to do, and the container exits.",
          msgs: [{ from: "cli", to: "dockerd", label: "docker run -it alpine" }],
          badges: { proc: { text: "PID 1: sh, waiting for you", tone: "ok" } },
          result: { ok: true, text: "Exited (0) meant: done, not broken" },
        },
      ],
    },
    {
      id: "stop",
      label: "docker stop",
      intro:
        "A Node.js server started as `CMD [\"node\", \"server.js\"]`, with no SIGTERM handler. `docker stop` hangs, then the exit code is 137. The timings come from the daemon's own event log.",
      steps: [
        {
          title: "docker stop sends SIGTERM",
          caption:
            "The CLI sends one request with no timeout in it, so the daemon uses its default grace period. It sends SIGTERM to PID 1: please finish up and exit.",
          msgs: [
            { from: "cli", to: "dockerd", label: "POST /containers/…/stop" },
            { from: "dockerd", to: "proc", label: "SIGTERM" },
          ],
          badges: { proc: { text: "node is PID 1, no handler", tone: "warn" } },
          log: ["+0.000s  kill  signal=15"],
        },
        {
          title: "PID 1 ignores it",
          caption:
            "Any other process would die on an unhandled SIGTERM. PID 1 doesn't: the kernel never applies a signal's default action to a namespace's first process. Node installed no handler, so the signal does nothing.",
          msgs: [{ from: "proc", to: "proc", label: "SIGTERM ignored" }],
          badges: { proc: { text: "still serving", tone: "warn" } },
          log: ["+0.000s  kill  signal=15", "# (nothing happens)"],
        },
        {
          title: "The grace period runs out: SIGKILL",
          caption:
            "SIGKILL can't be ignored, not even by PID 1. Docker documents a 10-second default; the Docker Desktop we tested sent SIGKILL after 3.06 seconds. Exit code 137 is 128 + 9: killed by signal 9.",
          msgs: [{ from: "dockerd", to: "proc", label: "SIGKILL", tone: "bad" }],
          badges: { proc: { text: "killed", tone: "bad" } },
          log: ["+0.000s  kill  signal=15", "+3.059s  kill  signal=9", "+3.559s  die   exitCode=137"],
          result: { ok: false, text: "exit 137 after the whole grace period" },
        },
        {
          title: "With a handler, or with --init",
          caption:
            "Add `process.on(\"SIGTERM\", …)` that closes the server, and the container exits on its own: 0.83 seconds, exit 0. Or run with `--init`: a tiny init becomes PID 1, forwards the signal, and node dies by it normally: 0.76 seconds, exit 143.",
          msgs: [
            { from: "dockerd", to: "proc", label: "SIGTERM" },
            { from: "proc", to: "dockerd", label: "exit 0 after 0.83 s", tone: "ok" },
          ],
          badges: { proc: { text: "closes the server, exits", tone: "ok" } },
          log: ["+0.000s  kill  signal=15", "+0.825s  die   exitCode=0", "# --init instead: die after 0.758s, exitCode=143"],
          result: { ok: true, text: "exit 0 in 0.83 s" },
        },
      ],
    },
  ],
};

/* ------------------------------------------------------------------ container networking and DNS */

export const CONTAINER_DNS: FlowData = {
  title: "Who answers when your app connects to api",
  sub: "a user-defined bridge network, shopnet (172.18.0.0/16), on Docker Desktop 4.94",
  logTitle: "Inside the containers",
  actors: [
    { id: "app", label: "app", sub: "172.18.0.3", icon: "container" },
    { id: "dns", label: "Docker DNS", sub: "127.0.0.11", icon: "daemon" },
    { id: "api", label: "api", sub: "172.18.0.2", icon: "container" },
    { id: "nat", label: "Bridge + NAT", sub: "br-46b2c47dd6ac", icon: "proxy" },
    { id: "net", label: "Internet", sub: "example.com", icon: "internet" },
  ],
  scenarios: [
    {
      id: "name",
      label: "By name",
      intro: "Both containers are on a network you created with `docker network create shopnet`. The app connects to `http://api/`. Follow the name, then the packets.",
      steps: [
        {
          title: "The app asks its resolver",
          caption:
            "Docker wrote the container's `/etc/resolv.conf`: one nameserver, `127.0.0.11`, an address on the container's own loopback. The query never leaves the container's network namespace.",
          msgs: [{ from: "app", to: "dns", label: "A? api" }],
          badges: { app: { text: "nameserver 127.0.0.11" } },
          log: ["$ cat /etc/resolv.conf", "nameserver 127.0.0.11", "options ndots:0", "# ExtServers: [host(192.168.65.7)]"],
        },
        {
          title: "Nothing listens on port 53",
          caption:
            "Rules inside the container's namespace send port 53 to a random high port on the same address. That socket belongs to dockerd, which opened it inside the container's namespace. The container itself runs nothing but your app.",
          msgs: [{ from: "app", to: "dns", label: "udp :53 → :52797" }],
          badges: { dns: { text: "dockerd's socket" } },
          log: [
            "-A DOCKER_OUTPUT -d 127.0.0.11/32 -p udp -m udp --dport 53 -j DNAT --to-destination 127.0.0.11:52797",
            "-A DOCKER_OUTPUT -d 127.0.0.11/32 -p tcp -m tcp --dport 53 -j DNAT --to-destination 127.0.0.11:33365",
            "udp   UNCONN  127.0.0.11:52797",
            "tcp   LISTEN  127.0.0.11:33365",
          ],
        },
        {
          title: "Docker answers from its own records",
          caption:
            "dockerd knows every container on shopnet and its address, and answers in no time. Note the TTL: 600 seconds. Anything that caches the answer can keep using it for ten minutes.",
          msgs: [{ from: "dns", to: "app", label: "api → 172.18.0.2 (TTL 600)", tone: "ok" }],
          log: [";; ANSWER SECTION:", "api.            600   IN   A   172.18.0.2", ";; Query time: 0 msec", ";; SERVER: 127.0.0.11#53(127.0.0.11) (UDP)"],
        },
        {
          title: "The traffic goes straight across the bridge",
          caption:
            "DNS only handed over an address. The connection goes from the app's `eth0`, through its virtual cable, across the bridge, and into api's: no NAT, no port publishing. Inside one network, every port of every container is reachable.",
          msgs: [
            { from: "app", to: "api", label: "GET / → 172.18.0.2:80" },
            { from: "api", to: "app", label: "200 OK", tone: "ok" },
          ],
          result: { ok: true, text: "found by name, reached directly" },
        },
      ],
    },
    {
      id: "default",
      label: "Default bridge",
      intro: "The same two containers started without `--network`, so they land on Docker's default bridge network. Same Docker, same name, different answer.",
      steps: [
        {
          title: "No embedded DNS here",
          caption:
            "On the default bridge, Docker copies the host's resolver into the container instead of using `127.0.0.11`. The host's DNS has never heard of your containers.",
          msgs: [{ from: "app", to: "nat", label: "A? api-default → host DNS" }],
          badges: { app: { text: "nameserver 192.168.65.7" } },
          log: ["$ cat /etc/resolv.conf", "nameserver 192.168.65.7", "# Based on host file: '/etc/resolv.conf' (legacy)"],
        },
        {
          title: "The name doesn't exist",
          caption:
            "The container is running, its IP works, but its name resolves nowhere. Container names on the default bridge were only ever resolvable through the old `--link` flag. Create a network, and names work.",
          msgs: [{ from: "nat", to: "app", label: "no such name", tone: "bad" }],
          log: ["$ docker run --rm alpine ping -c1 -W1 api-default", "! ping: bad address 'api-default'"],
          result: { ok: false, text: "names work only on user-defined networks" },
        },
      ],
    },
    {
      id: "out",
      label: "To the internet",
      intro: "The app calls an outside API. Its address, 172.18.0.3, is private: no router on the internet could send a reply to it.",
      steps: [
        {
          title: "Outside names are forwarded",
          caption: "Docker's DNS doesn't know example.com, so it forwards the question to the host's resolver, the `ExtServers` line in resolv.conf, and passes the answer back.",
          msgs: [
            { from: "app", to: "dns", label: "A? example.com" },
            { from: "dns", to: "nat", label: "forward to 192.168.65.7" },
            { from: "dns", to: "app", label: "104.20.23.154", tone: "ok" },
          ],
          log: ["example.com.    300   IN   A   104.20.23.154", ";; SERVER: 127.0.0.11#53(127.0.0.11) (UDP)"],
        },
        {
          title: "The source address is rewritten on the way out",
          caption:
            "Packets from shopnet that leave through anything but its own bridge are masqueraded: their source becomes the host's address, and replies are translated back. That one rule is all \"containers have internet access\" means.",
          msgs: [
            { from: "app", to: "nat", label: "from 172.18.0.3" },
            { from: "nat", to: "net", label: "from the host's address" },
          ],
          badges: { nat: { text: "MASQUERADE" } },
          log: ["-A POSTROUTING -s 172.18.0.0/16 ! -o br-46b2c47dd6ac -j MASQUERADE"],
        },
        {
          title: "HTTP works. HTTPS didn't, on this laptop",
          caption:
            "Plain HTTP came back fine. HTTPS failed: a security product on this laptop re-signs HTTPS traffic with its own certificate. The host trusts that certificate; the container has its own certificate store, which doesn't.",
          msgs: [
            { from: "net", to: "app", label: "HTTP: 200", tone: "ok" },
            { from: "net", to: "app", label: "HTTPS: unknown certificate", tone: "bad" },
          ],
          log: ["$ wget -qO- http://example.com/ | grep -o '<title>.*</title>'", "<title>Example Domain</title>", "$ node -e \"fetch('https://example.com/')\"", "! fetch failed: SELF_SIGNED_CERT_IN_CHAIN - self-signed certificate in certificate chain"],
          result: { ok: false, text: "the container trusts its own CA list, not the host's" },
        },
      ],
    },
    {
      id: "restart",
      label: "Restarted",
      intro: "A proxy in front of api looked up its address once, at startup, and kept it. Then api was stopped and started again.",
      steps: [
        {
          title: "The address is looked up and kept",
          caption: "Many proxies and connection pools resolve a name once and reuse the address. Docker's 600-second TTL invites caching too.",
          msgs: [
            { from: "app", to: "dns", label: "A? api" },
            { from: "dns", to: "app", label: "172.18.0.2", tone: "ok" },
          ],
          badges: { app: { text: "cached api = 172.18.0.2" } },
        },
        {
          title: "api stops, and its address is reused",
          caption: "While api was down, another container joined shopnet and was given the free address 172.18.0.2. Addresses on a network are handed out again, not reserved.",
          msgs: [{ from: "nat", to: "api", label: "172.18.0.2 → a new container", tone: "warn" }],
          badges: { api: { text: "stopped", tone: "warn" } },
          log: ["api before:        172.18.0.2", "squatter took:     172.18.0.2", "api after restart: 172.18.0.5"],
        },
        {
          title: "The cached address now reaches the wrong container",
          caption:
            "DNS already says 172.18.0.5. The proxy still sends to 172.18.0.2, which now belongs to something else: a refused connection if you're lucky, the wrong service if you're not. Resolve names at request time, or reload whatever cached them.",
          msgs: [
            { from: "app", to: "nat", label: "→ 172.18.0.2 (stale)", tone: "bad" },
            { from: "dns", to: "app", label: "api is now 172.18.0.5" },
          ],
          badges: { api: { text: "now 172.18.0.5", tone: "ok" } },
          log: ["$ dig +short api", "172.18.0.5"],
          result: { ok: false, text: "names are stable; addresses aren't" },
        },
      ],
    },
  ],
};
