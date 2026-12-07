export const site = {
  name: "Dev Ledger",
  url: "https://adarshdebata.github.io/dev-ledger",
  basePath: process.env.NEXT_PUBLIC_BASE_PATH ?? "",
  description:
    "A running record of backend engineering: practical, interactive deep dives for developers, from students to seniors.",
  theme: "Engineering Under the Hood",
  tagline: "Simple, visual explanations of the tech you use every day.",
  hook: "You use it every day. But do you actually know what happens underneath?",
  author: {
    name: "Adarsh Kumar Debata",
    role: "Backend developer · fintech and digital payments",
    github: "https://github.com/adarshdebata",
  },
  repo: "https://github.com/adarshdebata/dev-ledger",
  pageSize: 10,
};

/** Absolute URL for a site path such as "/posts/x/". */
export const absoluteUrl = (path = "/") => `${site.url}${path}`;

/** Page metadata alternates: a canonical URL plus the RSS feed (Next merges metadata shallowly). */
export const alternates = (canonical: string) => ({
  canonical,
  types: { "application/rss+xml": [{ url: "/rss.xml", title: "Dev Ledger" }] },
});

/** Path with the GitHub Pages base path, for places next/link doesn't handle. */
export const withBase = (path: string) => `${site.basePath}${path}`;

export type SeriesInfo = { n: number; title: string; blurb: string };

export const series: SeriesInfo[] = [
  { n: 1, title: "The Web You Think You Understand", blurb: "How the web really works: requests, browsers, HTTPS and DNS, in plain words." },
  { n: 2, title: "Things We Install Without Understanding", blurb: "Popular tools like Nginx, npm and CDNs: what they actually do once installed." },
  { n: 3, title: "Docker Under the Hood", blurb: "What a container really is, built up one simple step at a time." },
  { n: 4, title: "Databases Under the Hood", blurb: "What your database does behind the scenes every time you run a query." },
  { n: 5, title: "Distributed Systems", blurb: "What changes when work is split across many machines that can fail." },
];

export const getSeries = (n: number) => series.find((s) => s.n === n);

export type WeekDay = {
  day: number;
  title: string;
  /** Set once the post exists; until then the day shows as being written or coming soon. */
  slug?: string;
  /** What the post will cover, shown while it's still to come. Once it's out, its own subtitle takes over. */
  about?: string;
};
export type Week = { n: number; title: string; blurb: string; days: WeekDay[] };

/**
 * The publishing plan: one theme a week, posts in reading order. `day` only orders them;
 * it's never shown (titles stay plain, and readers see "Week 1: <title>" plus what's coming).
 * The current week is the first one with a post still to come (`getCurrentWeek` in lib/posts.ts).
 */
export const weeks: Week[] = [
  {
    n: 1,
    title: "The Request You Never See",
    blurb: "Seven posts, one request: every stop between pressing Enter and seeing the answer.",
    days: [
      { day: 1, title: "One Request, Seven Stops: What Happens After You Press Enter", slug: "one-request-seven-stops" },
      { day: 2, title: "DNS: How a Name Becomes an Address (and When It Lies)", slug: "dns-how-a-name-becomes-an-address" },
      { day: 3, title: "TCP & TLS: The Handshakes Before Your First Byte", slug: "tcp-and-tls-handshakes" },
      { day: 4, title: "HTTP Headers: The Conversation Inside Every Request", slug: "http-headers-the-conversation" },
      { day: 5, title: "Your Browser Just Blocked Your Request. Why?", slug: "your-browser-blocked-your-request" },
      { day: 6, title: "You Installed Helmet. What Did It Actually Change?", slug: "you-installed-helmet" },
      { day: 7, title: "127.0.0.1 vs 0.0.0.0: Why It Works Locally but Not in Docker", slug: "127-0-0-1-vs-0-0-0-0" },
    ],
  },
  {
    n: 2,
    title: "Things We Install Without Understanding",
    blurb:
      "The tools you set up once and never look inside again: what npm install really builds, what a lockfile pins, and the proxy, load balancer and CDN that stand between your app and its users.",
    days: [
      {
        day: 1,
        title: "You Ran npm install. Where Did All Those Packages Come From?",
        slug: "you-ran-npm-install",
        about:
          "One line in package.json becomes hundreds of folders. Follow npm as it resolves versions against the registry, reuses its cache, checks every download and runs install scripts you never read.",
      },
      {
        day: 2,
        title: "Why Is node_modules So Huge? And How Does require() Find Anything in It?",
        slug: "why-node-modules-is-huge",
        about:
          "Why one dependency brings dozens more, how the same package ends up installed twice, what hoisting flattens, and how require() walks up your folders until it finds a match.",
      },
      {
        day: 3,
        title: "It Worked Yesterday. What Does Your Lockfile Actually Lock?",
        slug: "what-your-lockfile-locks",
        about:
          "Version ranges versus the exact versions and checksums a lockfile pins, why CI should run npm ci, and why a package's own lockfile is ignored the moment someone installs it.",
      },
      {
        day: 4,
        title: "Your App Works with npm. Why Does It Break with pnpm?",
        slug: "npm-works-pnpm-breaks",
        about:
          "The shared store, hard links and symlinks behind pnpm's node_modules, why they save so much disk, and the phantom dependencies that npm's flat folder let you use without declaring.",
      },
      {
        day: 5,
        title: "502 Bad Gateway: Who Is the Gateway, and What Went Bad?",
        slug: "502-bad-gateway",
        about:
          "What a reverse proxy like Nginx does in front of your app, how it differs from a forward proxy, and what 502, 504 and 413 each tell you about where a request died.",
      },
      {
        day: 6,
        title: "Your Load Balancer Is Working. So Why Is One Server Doing All the Work?",
        slug: "load-balancer-one-busy-server",
        about:
          "What a load balancer actually spreads (connections or requests), how health checks pick who gets traffic, and why keep-alive, WebSockets and sticky sessions leave one server busy and another idle.",
      },
      {
        day: 7,
        title: "Your Fix Is Live. Why Do Users Still See the Old Version?",
        slug: "why-users-see-the-old-version",
        about:
          "The caches between your server and your users: how a CDN decides what to keep and for how long, reading HIT and MISS headers, purging, and why hashed file names beat purging.",
      },
    ],
  },
  {
    n: 3,
    title: "Docker Under the Hood",
    blurb:
      "What a container really is, built up one step at a time: what docker run starts, why a container isn't a small VM, how layers and the build cache decide what rebuilds, and where a container's network and data actually live.",
    days: [
      {
        day: 1,
        title: "You Typed docker run. What Actually Started?",
        slug: "you-typed-docker-run",
        about:
          "An image is a stack of files, a container is a process. Follow docker run as it pulls layers, creates the container, gives it its own view of the machine and starts your command.",
      },
      {
        day: 2,
        title: "A Container Isn't a Small VM. So What Is It?",
        slug: "a-container-isnt-a-small-vm",
        about:
          "Namespaces decide what a process can see, cgroups decide how much it can use. Why your container shows up in the host's process list, what OOMKilled means, and what isolation you really get.",
      },
      {
        day: 3,
        title: "You Changed One Line. Why Did Docker Rebuild Everything?",
        slug: "why-docker-rebuilt-everything",
        about:
          "How each Dockerfile instruction becomes a layer, how the build cache decides what to reuse, and why the order of COPY and RUN decides whether a rebuild takes seconds or minutes.",
      },
      {
        day: 4,
        title: "Why Is Your Docker Image 1 GB?",
        slug: "why-your-docker-image-is-1gb",
        about:
          "Where the gigabyte comes from: the base image, build tools, node_modules and caches you never meant to ship. Multi-stage builds, .dockerignore and distroless images, measured.",
      },
      {
        day: 5,
        title: "Your Containers Find Each Other by Name. Who Answers?",
        slug: "containers-find-each-other-by-name",
        about:
          "How a container gets its own network and address, how Docker's built-in DNS turns a service name into an IP, and how traffic gets from a container out to the internet and back.",
      },
      {
        day: 6,
        title: "You Removed the Container. Where Did Your Data Go?",
        slug: "where-did-your-container-data-go",
        about:
          "The writable layer that disappears with the container, volumes that outlive it and bind mounts that share your folders, and the permission and performance surprises of each.",
      },
      {
        day: 7,
        title: "docker compose up Said Started. Why Is Your App Still Failing?",
        slug: "docker-compose-up-said-started",
        about:
          "What Compose actually creates, the order it starts things in, why depends_on doesn't wait for your database to be ready, and how health checks fix it.",
      },
    ],
  },
  {
    n: 4,
    title: "Databases Under the Hood",
    blurb:
      "What your database does with every query, one step at a time: how it finds rows, why an index helps and when it doesn't, why a crash doesn't lose what you committed, what happens when two requests change the same row, and why your app can time out while the database sits idle.",
    days: [
      {
        day: 1,
        title: "You Ran SELECT. What Did the Database Actually Do?",
        slug: "you-ran-select",
        about:
          "One query, followed from your app into Postgres and back: the process that serves your connection, the parser, the planner and its guesses, the 8 KB pages it reads, and why the same query is instant on your laptop and slow in production.",
      },
      {
        day: 2,
        title: "You Added an Index. Why Is the Query Still Slow?",
        slug: "you-added-an-index",
        about:
          "How a B-tree finds one row in a million by reading four pages, why the planner sometimes walks past your index, what every index costs your writes, and why page 5,000 of a list is slow when page 1 is instant.",
      },
      {
        day: 3,
        title: "The Database Crashed Mid-Write. Why Is Your Data Still There?",
        slug: "database-crashed-mid-write",
        about:
          "What an INSERT really writes, and in what order: a page in memory, a record in the write-ahead log, a flush to disk at COMMIT. Then we kill Postgres in the middle of a write and watch it replay the log.",
      },
      {
        day: 4,
        title: "Two Requests Updated the Same Row. Which One Won?",
        slug: "two-requests-same-row",
        about:
          "Transactions and ACID with a real balance update: how two requests that read before they write lose money, what each isolation level lets a transaction see, and the fixes that actually hold.",
      },
      {
        day: 5,
        title: "Your Query Is Stuck. Who Is It Waiting For?",
        slug: "your-query-is-stuck",
        about:
          "Row locks, table locks and the queue in front of them: how one forgotten transaction or one ALTER TABLE can freeze every query, how to find who is blocking whom, and why Postgres cancels one side of a deadlock.",
      },
      {
        day: 6,
        title: "Your Database Is Fine. Why Is Your App Timing Out?",
        slug: "database-fine-app-timing-out",
        about:
          "What a database connection really costs, why apps borrow them from a pool, how a few slow queries or one leaked connection empty that pool while the database sits idle, and the N+1 queries that make it worse.",
      },
      {
        day: 7,
        title: "You Just Saved It. Why Does the Page Still Show the Old Data?",
        slug: "replica-shows-old-data",
        about:
          "Why databases come in pairs, how a replica copies the primary by replaying its write-ahead log, and why reading from it right after a write can show you the past.",
      },
    ],
  },
];

/** Where a post sits in the weekly plan, and what comes after it: the next day, or the next week's first post. */
export function weekPlace(slug: string) {
  for (const [i, week] of weeks.entries()) {
    const day = week.days.find((d) => d.slug === slug);
    if (!day) continue;
    const later = week.days.find((d) => d.day === day.day + 1);
    const nextWeek = weeks[i + 1];
    const next = later ? { week, day: later } : nextWeek?.days[0] ? { week: nextWeek, day: nextWeek.days[0] } : undefined;
    return { week, day, next };
  }
  return undefined;
}

/** "Week 1: The Request You Never See" for a post in the plan, otherwise "Series 2". */
export function placeLabel(post: { slug: string; series: number }) {
  const at = weekPlace(post.slug);
  return at ? weekName(at.week) : `Series ${post.series}`;
}

export const weekName = (w: Week) => `Week ${w.n}: ${w.title}`;

export type ChainId = "request" | "payment";
export type ChainStage = { name: string; roadmap: number[]; note: string };
export type Chain = { id: ChainId; title: string; blurb: string; stages: ChainStage[] };

export const chains: Chain[] = [
  {
    id: "request",
    title: "Follow One Request",
    blurb: "One click, traced from the browser to the database and back: every hop gets its own article.",
    stages: [
      { name: "Browser", roadmap: [1, 3, 9, 10, 11], note: "Same-origin policy, CORS and what fetch() really does." },
      { name: "DNS", roadmap: [15, 16], note: "Turning a name into an address, and what happens when that fails." },
      { name: "TCP", roadmap: [17, 18, 19], note: "Handshakes, connections and keep-alive." },
      { name: "TLS", roadmap: [13, 14], note: "How a browser decides to trust a server." },
      { name: "HTTP", roadmap: [2, 4, 5, 6, 20], note: "Methods, status codes, headers and protocol versions." },
      { name: "CDN", roadmap: [25, 26], note: "Edge caches and why Cloudflare sits in front of everything." },
      { name: "Load balancer", roadmap: [24], note: "What exactly is being balanced." },
      { name: "Reverse proxy", roadmap: [22, 23, 32], note: "Nginx and friends: the server in front of your server." },
      { name: "Node.js", roadmap: [39, 40], note: "What happens when your process starts listening." },
      { name: "Middleware", roadmap: [21], note: "The pipeline every request walks through." },
      { name: "Authentication", roadmap: [7, 8], note: "Sessions, cookies and who the request belongs to." },
      { name: "Database", roadmap: [61, 76], note: "Queries, connections and pools." },
      { name: "Response", roadmap: [5], note: "The trip back, and what the browser does with it." },
    ],
  },
  {
    id: "payment",
    title: "Follow One Payment",
    blurb: "A single payment, traced from the button click to settlement and reconciliation.",
    stages: [
      { name: "User", roadmap: [], note: "A tap on a Pay button starts a long journey." },
      { name: "Frontend", roadmap: [], note: "What the client must get right before anything is sent." },
      { name: "API", roadmap: [81, 82], note: "The first network hop, and the first place things can time out." },
      { name: "Authentication", roadmap: [8], note: "Proving who is paying." },
      { name: "Payment service", roadmap: [99], note: "Where a payment becomes a record with a lifecycle." },
      { name: "Idempotency", roadmap: [87, 88, 89], note: "Making sure one click is one payment." },
      { name: "Database", roadmap: [66, 67, 68], note: "Transactions that must never half-happen." },
      { name: "Queue", roadmap: [92, 93, 94], note: "Outboxes, consumers and duplicate messages." },
      { name: "PSP", roadmap: [83, 84], note: "Calling a provider you don't control." },
      { name: "Bank", roadmap: [100], note: "Where the money actually moves." },
      { name: "Settlement", roadmap: [100], note: "When a payment is really final." },
      { name: "Reconciliation", roadmap: [], note: "Proving every record matches every rupee." },
    ],
  },
];

export const getChain = (id: string) => chains.find((c) => c.id === id);

export type RoadmapItem = { n: number; series: number; title: string };

const roadmapTitles: string[] = [
  // Series 1
  "What actually happens when you type a URL and press Enter?",
  "What is an HTTP request, really?",
  "What actually happens when you call fetch()?",
  "HTTP methods aren't just GET, POST, PUT and DELETE",
  "HTTP status codes: what 200, 201, 204, 400 and 500 actually mean",
  "Headers: the metadata travelling with every request",
  "Cookies vs localStorage vs sessionStorage",
  "What is a session, and where does it actually live?",
  "What is CORS and why does your browser care?",
  "CORS is not a server-to-server security mechanism",
  "Preflight requests: why did my browser send OPTIONS?",
  "What is CSRF and how is it different from CORS?",
  "What is HTTPS actually doing?",
  "TLS: how does a browser trust a server?",
  "What is DNS, and why isn't a domain name an IP address?",
  "What happens when DNS goes wrong?",
  "TCP vs HTTP: they are not the same thing",
  "Why does TCP need a handshake?",
  "HTTP keep-alive: why doesn't every request open a new connection?",
  "HTTP/1.1 vs HTTP/2 vs HTTP/3: what actually changed?",
  // Series 2
  "You installed Helmet. What did it actually change?",
  "What does a reverse proxy actually do?",
  "Nginx isn't a magical \"server\"",
  "What is a load balancer actually balancing?",
  "What is a CDN actually doing?",
  "Why does Cloudflare sit in front of so many websites?",
  "What is a firewall actually blocking?",
  "What is a port?",
  "What does localhost actually mean?",
  "127.0.0.1 vs 0.0.0.0: why does my app work locally but not in Docker?",
  "What is a proxy?",
  "Forward proxy vs reverse proxy",
  "What does curl actually do?",
  "What does Postman actually do?",
  "What happens when you run npm install?",
  "What is node_modules, and why is it so huge?",
  "What does package-lock.json actually lock?",
  "npm vs pnpm: what is actually different?",
  "What happens when you run a Node.js application?",
  "What does \"port already in use\" actually mean?",
  // Series 3
  "What is a Docker container, actually?",
  "A container is not a lightweight VM",
  "What actually happens when you run docker run?",
  "Docker images are not containers",
  "What is a Docker layer?",
  "Why does Docker build cache work?",
  "What is a Dockerfile actually producing?",
  "Why does COPY order matter in Docker?",
  "What are Linux namespaces?",
  "What are cgroups and why does Docker need them?",
  "How does a container get its own network?",
  "Why can two containers talk to each other by name?",
  "What actually happens when you run docker compose up?",
  "Why does my container have internet access?",
  "What happens to data when a container dies?",
  "Volumes vs bind mounts",
  "Why does my Docker image have 1 GB of dependencies?",
  "Multi-stage builds explained from first principles",
  "Distroless images: what did we remove?",
  "Docker security: what isolation does a container actually provide?",
  // Series 4
  "What actually happens when you run SELECT?",
  "Why does a database need an index?",
  "B-trees explained without making them boring",
  "Why can an index make a query slower?",
  "What actually happens during an INSERT?",
  "What is a database transaction?",
  "ACID explained with a real transaction",
  "What happens when two transactions modify the same row?",
  "Database locks: what are we actually locking?",
  "Isolation levels: why can't everyone just read the latest data?",
  "What is a deadlock?",
  "What happens when your database crashes during a write?",
  "What is WAL and why does PostgreSQL need it?",
  "Replication: why do we have more than one database?",
  "Why can a read replica return old data?",
  "Connection pools: why don't we open a connection per request?",
  "What happens when the connection pool is exhausted?",
  "N+1 queries: the problem hiding inside innocent code",
  "Offset pagination vs cursor pagination",
  "Soft delete: convenient pattern or future problem?",
  // Series 5
  "Your function call is reliable. Your network call isn't.",
  "What actually happens when a network request times out?",
  "A timeout does not mean the operation failed",
  "Why retrying a request can create a bigger problem",
  "Exponential backoff explained",
  "Why random jitter exists",
  "What is idempotency?",
  "Why payment APIs need idempotency keys",
  "How do you prevent the same payment from happening twice?",
  "At-most-once vs at-least-once vs exactly-once",
  "Why \"exactly once\" is harder than it sounds",
  "What happens when your database succeeds but Kafka fails?",
  "The transactional outbox pattern",
  "What happens when a Kafka consumer processes the same message twice?",
  "What is eventual consistency?",
  "Why distributed systems can't always agree immediately",
  "What happens when Redis goes down?",
  "Circuit breakers: why stop calling a broken service?",
  "How a payment actually moves through a system",
  "A ₹100 payment: from button click to bank settlement",
];

export const roadmap: RoadmapItem[] = roadmapTitles.map((title, i) => ({
  n: i + 1,
  series: Math.floor(i / 20) + 1,
  title,
}));

export const external = {
  title: "npm to pnpm Migration",
  blurb: "A real migration story: the undeclared dependency pnpm exposed, a Jest 30 surprise, and the Docker build we had been getting wrong.",
  url: "https://adarshdebata.github.io/npm-to-pnpm-migration/",
};
