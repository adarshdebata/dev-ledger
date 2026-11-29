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

/* ------------------------------------------------------------------ docker compose up */

export const COMPOSE_START: FlowData = {
  title: "docker compose up, second by second",
  sub: "db: postgres:18-alpine with a 5-second init script · app: Node.js 24 + pg, connects at startup",
  logTitle: "Logs (times since db started)",
  actors: [
    { id: "compose", label: "docker compose", sub: "v5.5.1", icon: "terminal" },
    { id: "db", label: "db", sub: "postgres:18-alpine", icon: "database" },
    { id: "app", label: "app", sub: "Node.js 24 + pg", icon: "container" },
  ],
  scenarios: [
    {
      id: "plain",
      label: "depends_on only",
      intro: "`depends_on: [db]` and nothing else. Compose starts db first, then the app, and finishes with exit code 0.",
      steps: [
        {
          title: "Compose creates everything and starts db",
          caption:
            "A network, a volume, two containers, named after the project. `Started` means db's main process started. Postgres has only just begun creating its database files.",
          msgs: [{ from: "compose", to: "db", label: "create + start" }],
          badges: { db: { text: "initdb running" } },
          log: ["+0.0s   Network shop_default Created", "+0.0s   Volume shop_pgdata Created", "+0.0s   Container shop-db-1 Started"],
        },
        {
          title: "1.3 seconds later, it starts the app",
          caption: "That's all `depends_on` waits for in its short form: the dependency's container to be started. Compose prints `Started` again and exits 0. As far as it's concerned, it's done.",
          msgs: [{ from: "compose", to: "app", label: "start: db is started" }],
          badges: { db: { text: "initdb running" }, app: { text: "connecting…" } },
          log: ["+1.3s   Container shop-app-1 Started", "$ echo $?", "0"],
        },
        {
          title: "The app connects, and nothing is listening",
          caption: "Postgres isn't accepting TCP connections yet, so the connection is refused at once. The app logs it and exits with 1.",
          msgs: [{ from: "app", to: "db", label: "connect 172.18.0.2:5432", tone: "bad" }],
          badges: { db: { text: "initdb running" }, app: { text: "exited (1)", tone: "bad" } },
          log: ["+3.2s   app-1  cannot reach the database: ECONNREFUSED connect ECONNREFUSED 172.18.0.2:5432"],
        },
        {
          title: "Postgres is ready 13.3 seconds after it started",
          caption:
            "First initdb, then a temporary server that runs the init scripts (ours sleeps 5 seconds), then a restart into the real server. Only that one listens on port 5432. By then the app had been dead for ten seconds.",
          msgs: [{ from: "db", to: "db", label: "listening on 5432", tone: "ok" }],
          badges: { db: { text: "ready, 13.3 s", tone: "ok" }, app: { text: "exited (1)", tone: "bad" } },
          log: [
            "+7.3s   initdb: warning: enabling \"trust\" authentication for local connections",
            "+13.2s  PostgreSQL init process complete; ready for start up.",
            "+13.3s  LOG:  listening on IPv4 address \"0.0.0.0\", port 5432",
            "+13.3s  LOG:  database system is ready to accept connections",
          ],
          result: { ok: false, text: "app died 10 s before the database was ready" },
        },
      ],
    },
    {
      id: "socket",
      label: "Healthcheck: socket",
      intro:
        "The healthcheck from countless examples, `pg_isready -U postgres`, every second, and `condition: service_healthy` on the app. Compose waits for db to be healthy. Watch what healthy means here.",
      steps: [
        {
          title: "db starts; Compose waits",
          caption: "This time Compose holds the app back and polls db's health status. The healthcheck runs inside db every second.",
          msgs: [{ from: "compose", to: "db", label: "start, then wait for healthy" }],
          badges: { db: { text: "initdb running" } },
          log: ["+0.0s   Container shop-db-1 Started", "+0.0s   Container shop-db-1 Waiting"],
        },
        {
          title: "A temporary server starts, on a socket only",
          caption:
            "To run the init scripts, the entrypoint starts Postgres with TCP turned off: it listens on a Unix socket inside the container, nothing else. And it logs the very same line the real server will: ready to accept connections.",
          msgs: [{ from: "db", to: "db", label: "temp server: socket only" }],
          badges: { db: { text: "init scripts, no TCP", tone: "warn" } },
          log: ["+4.0s   LOG:  listening on Unix socket \"/run/postgresql/.s.PGSQL.5432\"", "+4.0s   LOG:  database system is ready to accept connections"],
        },
        {
          title: "The healthcheck passes: it asked the socket",
          caption: "Without `-h`, pg_isready connects through that Unix socket, which is up. Docker marks db healthy, and Compose starts the app.",
          msgs: [
            { from: "db", to: "db", label: "pg_isready → accepting", tone: "ok" },
            { from: "compose", to: "app", label: "start: db is healthy" },
          ],
          badges: { db: { text: "healthy", tone: "ok" }, app: { text: "connecting…" } },
          log: ["/run/postgresql:5432 - accepting connections", "+4.4s   health_status: healthy", "+4.9s   Container shop-app-1 Started"],
        },
        {
          title: "The app connects over TCP: refused",
          caption: "The app doesn't use the socket; it connects to db:5432 over the network, where nothing listens yet. Same error as with no healthcheck at all.",
          msgs: [{ from: "app", to: "db", label: "connect 172.18.0.2:5432", tone: "bad" }],
          badges: { db: { text: "healthy, no TCP", tone: "warn" }, app: { text: "exited (1)", tone: "bad" } },
          log: ["+6.1s   app-1  cannot reach the database: ECONNREFUSED connect ECONNREFUSED 172.18.0.2:5432"],
        },
        {
          title: "TCP opens 5.3 seconds after \"healthy\"",
          caption: "The init script finishes, the temporary server stops, the real one starts and listens on port 5432. Compose's output for this run: Healthy, Started, exit code 0.",
          msgs: [{ from: "db", to: "db", label: "listening on 5432", tone: "ok" }],
          badges: { db: { text: "ready, 9.7 s", tone: "ok" }, app: { text: "exited (1)", tone: "bad" } },
          log: ["+9.7s   LOG:  listening on IPv4 address \"0.0.0.0\", port 5432", "+9.7s   LOG:  database system is ready to accept connections"],
          result: { ok: false, text: "healthy is whatever your check says" },
        },
      ],
    },
    {
      id: "tcp",
      label: "Healthcheck: TCP",
      intro: "One change: `pg_isready -h 127.0.0.1 -U postgres -d shop`. Now the check uses TCP, the way the app does.",
      steps: [
        {
          title: "The temporary server doesn't count any more",
          caption: "During initialization only the socket exists, so a check over TCP keeps failing, and db stays unhealthy. Compose keeps the app waiting.",
          msgs: [{ from: "db", to: "db", label: "pg_isready -h 127.0.0.1: no response", tone: "warn" }],
          badges: { db: { text: "starting", tone: "warn" } },
          log: ["+5.9s   LOG:  listening on Unix socket \"/run/postgresql/.s.PGSQL.5432\"", "# health: starting (TCP not open yet)"],
        },
        {
          title: "TCP opens, the check passes, the app starts",
          caption: "The real server listens on 5432 at 12.2 seconds; the next check succeeds, and Compose starts the app 0.8 seconds later.",
          msgs: [
            { from: "db", to: "db", label: "127.0.0.1:5432 accepting", tone: "ok" },
            { from: "compose", to: "app", label: "start: db is healthy" },
          ],
          badges: { db: { text: "healthy", tone: "ok" } },
          log: ["+12.2s  LOG:  listening on IPv4 address \"0.0.0.0\", port 5432", "127.0.0.1:5432 - accepting connections", "+12.9s  Container shop-app-1 Started"],
        },
        {
          title: "First try, connected",
          caption: "The app's first and only connection attempt succeeds. Nothing else changed: same images, same order, one flag in the healthcheck.",
          msgs: [
            { from: "app", to: "db", label: "connect db:5432" },
            { from: "db", to: "app", label: "2 orders", tone: "ok" },
          ],
          badges: { db: { text: "healthy", tone: "ok" }, app: { text: "running", tone: "ok" } },
          log: ["+14.2s  app-1  connected to db, 2 orders", "+14.2s  app-1  listening on 3000"],
          result: { ok: true, text: "ready means: reachable the way the app connects" },
        },
      ],
    },
    {
      id: "restart",
      label: "restart: on-failure",
      intro: "No healthcheck, but `restart: on-failure` on the app. A popular fix. It works, eventually.",
      steps: [
        {
          title: "Crash, restart, crash",
          caption: "Each time the app exits with 1, Docker starts it again, waiting a little longer between attempts.",
          msgs: [
            { from: "app", to: "db", label: "connect: refused", tone: "bad" },
            { from: "app", to: "app", label: "restart" },
          ],
          badges: { app: { text: "crash loop", tone: "warn" } },
          log: ["22:44:38  cannot reach the database: ECONNREFUSED connect ECONNREFUSED 172.18.0.2:5432", "22:44:41  cannot reach the database: ECONNREFUSED connect ECONNREFUSED 172.18.0.2:5432", "22:44:43  cannot reach the database: ECONNREFUSED connect ECONNREFUSED 172.18.0.2:5432"],
        },
        {
          title: "Seventh time lucky",
          caption:
            "After six failures, Postgres is up and the app connects. `docker compose ps` says `Up 17 seconds`: nothing looks wrong. Only the restart count and the logs remember. In production, the same policy hides a real crash loop just as well.",
          msgs: [
            { from: "app", to: "db", label: "connect db:5432" },
            { from: "db", to: "app", label: "2 orders", tone: "ok" },
          ],
          badges: { app: { text: "Up 17 seconds", tone: "ok" } },
          log: ["22:44:44, :46, :48  three more ECONNREFUSED", "22:44:52  connected to db, 2 orders", "$ docker inspect shop-app-1 --format '{{.RestartCount}}'", "6"],
          result: { ok: true, text: "works, after 6 hidden crashes" },
        },
      ],
    },
  ],
};
