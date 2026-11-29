/**
 * Plain-language definitions shown when a reader hovers or taps a keyword
 * (`<Term id="origin">` in MDX). Keep each one short enough to read in a few seconds.
 */
export const glossary = {
  origin: {
    term: "Origin",
    def: "A website's home address: its scheme (http or https), its domain and its port. https://app.example.com and https://api.example.com are two different origins.",
  },
  cors: {
    term: "CORS",
    def: "Cross-Origin Resource Sharing. Rules that let a server say which other websites may read its answers inside a browser.",
  },
  "same-origin-policy": {
    term: "Same-origin policy",
    def: "The browser's basic safety rule: a page from one website can't read data from another website unless that website allows it.",
  },
  preflight: {
    term: "Preflight",
    def: "A quick “may I?” request (method OPTIONS) that the browser sends before some requests, to check the server will accept them.",
  },
  header: {
    term: "Header",
    def: "A small label sent along with a request or a response, like Content-Type: application/json. It carries extra details, not the main content.",
  },
  "status-code": {
    term: "Status code",
    def: "The three-digit number in every response that says how it went: 200 means OK, 404 means not found, 500 means the server failed.",
  },
  response: {
    term: "Response",
    def: "What the server sends back: a status code, some headers and usually a body, such as JSON.",
  },
  credentials: {
    term: "Credentials",
    def: "Things that prove who you are, mainly cookies. In fetch, credentials: 'include' tells the browser to send cookies to another website too.",
  },
  cookie: {
    term: "Cookie",
    def: "A small piece of data a website keeps in your browser. The browser sends it back with each request, which is how sites remember you're logged in.",
  },
  "simple-request": {
    term: "Simple request",
    def: "A request that a normal HTML form could already send: GET, HEAD or POST with only basic headers. The browser sends it without a preflight.",
  },
  fetch: {
    term: "fetch()",
    def: "The built-in JavaScript function a web page uses to make network requests.",
  },
  api: {
    term: "API",
    def: "A server that programs talk to instead of people. You send it an HTTP request and it usually replies with JSON.",
  },
  middleware: {
    term: "Middleware",
    def: "A function that runs on every request before your route code, for example to check the login or add headers.",
  },
  csrf: {
    term: "CSRF",
    def: "Cross-Site Request Forgery: another website tricks your browser into sending a request to a site you're logged in to, using your cookies.",
  },
  cdn: {
    term: "CDN",
    def: "Content Delivery Network: servers around the world that keep copies of your responses so people get them faster.",
  },
  proxy: {
    term: "Proxy",
    def: "A server that sits in front of your app and passes requests along to it. Nginx is a common example.",
  },
  cache: {
    term: "Cache",
    def: "A saved copy of an answer that can be reused instead of asking the server again.",
  },
  redirect: {
    term: "Redirect",
    def: "A response that says “go to this other URL instead”, using a 3xx status code such as 301 or 302.",
  },
  wildcard: {
    term: "Wildcard",
    def: "The * symbol, which means “anything” or “anyone”.",
  },
  allowlist: {
    term: "Allowlist",
    def: "A list of the only values you accept, such as the websites that may call your API.",
  },
  authentication: {
    term: "Authentication",
    def: "Checking who is making a request, for example with a login cookie or a token.",
  },
  token: {
    term: "Token",
    def: "A long string that proves who you are, usually sent in the Authorization header as “Bearer <token>”.",
  },
  port: {
    term: "Port",
    def: "A number that decides which program on a computer receives the traffic, like 443 for HTTPS or 3000 for a dev server.",
  },
  localhost: {
    term: "localhost",
    def: "Your own computer. localhost:3000 means port 3000 on the machine you're using.",
  },
  devtools: {
    term: "DevTools",
    def: "The developer tools built into your browser (press F12). The Console tab shows errors; the Network tab shows every request.",
  },
  "forbidden-header": {
    term: "Forbidden header",
    def: "A header that only the browser may set. JavaScript can't change it, so a web page can't fake its Origin.",
  },
  "opaque-response": {
    term: "Opaque response",
    def: "A response the browser hands over but won't let you look inside: no status, no headers, no body.",
  },
  "max-age": {
    term: "Max-Age",
    def: "How many seconds the browser may remember a preflight answer before asking again.",
  },
  vary: {
    term: "Vary",
    def: "A response header that tells caches the answer depends on part of the request. Vary: Origin means “different websites may get different answers”.",
  },
  idempotent: {
    term: "Idempotent",
    def: "Safe to repeat: doing it twice has the same effect as doing it once. Reading data is idempotent; placing an order usually isn't.",
  },
  xss: {
    term: "XSS",
    def: "Cross-site scripting: an attacker gets their own JavaScript to run inside your page, for example through a comment your site displays without escaping it.",
  },
  clickjacking: {
    term: "Clickjacking",
    def: "Another site loads your page in an invisible frame and tricks people into clicking buttons on it, like “Transfer” or “Delete account”.",
  },
  csp: {
    term: "Content-Security-Policy",
    def: "A header that tells the browser which scripts, styles, images and frames a page may use. Anything not on the list is blocked.",
  },
  hsts: {
    term: "HSTS",
    def: "HTTP Strict Transport Security: a header that tells the browser to use only HTTPS for your site, for a set number of seconds.",
  },
  "mime-type": {
    term: "MIME type",
    def: "The label that says what a file is, sent in the Content-Type header: text/html, image/png, application/json and so on.",
  },
  iframe: {
    term: "iframe",
    def: "An HTML element that shows one web page inside another, like a window in the wall.",
  },
  referer: {
    term: "Referer",
    def: "A request header that tells a site which page the user came from. (It really is spelled with one r: a typo in the early HTTP specs that stuck.)",
  },
  mitm: {
    term: "Man-in-the-middle",
    def: "Someone between you and the server, such as a fake Wi-Fi hotspot, who can read or change traffic that isn't encrypted.",
  },
  nonce: {
    term: "Nonce",
    def: "A random value made fresh for each response. A CSP can say “only run inline scripts that carry this exact nonce”.",
  },
  spectre: {
    term: "Spectre",
    def: "A family of CPU flaws that can let code on one web page read memory belonging to another page in the same browser process.",
  },
  dns: {
    term: "DNS",
    def: "The Domain Name System: the internet's phone book. It turns a name like api.example.com into an IP address.",
  },
  "ip-address": {
    term: "IP address",
    def: "The numeric address of a machine on the internet, like 203.0.113.10. Networks deliver to addresses, not names.",
  },
  resolver: {
    term: "DNS resolver",
    def: "The server that looks up names for you, usually run by your internet provider, your company or a public DNS service. It remembers answers for a while.",
  },
  tcp: {
    term: "TCP",
    def: "The protocol that gives two machines a reliable, ordered connection. It opens with a three-message handshake: SYN, SYN-ACK, ACK.",
  },
  tls: {
    term: "TLS",
    def: "The encryption behind HTTPS. Before any data moves, both sides agree on keys and the browser checks the server's certificate. DevTools still calls it SSL, its old name.",
  },
  certificate: {
    term: "Certificate",
    def: "A server's ID card for HTTPS: which domain it belongs to, who vouched for it, and when it expires. Browsers refuse expired ones, ones for the wrong name, and ones from an issuer they don't trust.",
  },
  "round-trip": {
    term: "Round trip",
    def: "The time for a message to reach the other side and for the reply to come back. Distance alone costs about 1 ms of round trip for every 100 km.",
  },
  ttfb: {
    term: "TTFB",
    def: "Time to first byte: how long from sending a request until the first byte of the response arrives. It includes the trip there and back, not just the server's work.",
  },
  "connection-reuse": {
    term: "Connection reuse",
    def: "Keeping a connection open after a response, so the next request to the same server skips DNS, the TCP handshake and TLS. HTTP/1.1 calls it keep-alive.",
  },
  http2: {
    term: "HTTP/2",
    def: "A newer version of HTTP that carries many requests at once over a single connection, so they don't queue behind HTTP/1.1's limit of six connections per server.",
  },
  compression: {
    term: "Compression",
    def: "Shrinking a response before it's sent, usually with gzip or Brotli. Text such as JSON and HTML often gets 70–90% smaller.",
  },
  ttl: {
    term: "TTL",
    def: "Time to live: how many seconds a DNS answer may be kept in a cache before it has to be asked for again.",
  },
  nxdomain: {
    term: "NXDOMAIN",
    def: "The DNS answer for “this name doesn't exist”. Caches remember that “no” too, for a time the domain sets.",
  },
  "authoritative-server": {
    term: "Authoritative name server",
    def: "The server that holds a domain's real records, set up by whoever runs the domain. Every other answer you get is a copy.",
  },
  "root-server": {
    term: "Root server",
    def: "The top of DNS. Root servers don't know any website's address; they only say which servers handle .com, .org, .in and the rest.",
  },
  tld: {
    term: "TLD",
    def: "Top-level domain: the last part of a name, like .com, .org or .in. Each one has its own set of servers.",
  },
  "hosts-file": {
    term: "Hosts file",
    def: "A small text file on your computer that maps names to addresses. It's checked before DNS, so a stale line in it overrides everything.",
  },
  "a-record": {
    term: "A record",
    def: "A DNS record that maps a name to an IPv4 address. An AAAA record does the same for an IPv6 address.",
  },
  cname: {
    term: "CNAME",
    def: "A DNS record that says “this name is really that other name”, so the resolver goes on to look up the other one.",
  },
  "search-suffix": {
    term: "DNS search suffix",
    def: "A domain your computer adds to names, so typing “wiki” can mean wiki.corp.example. Windows' nslookup adds it even to names that already have dots.",
  },
  sni: {
    term: "SNI",
    def: "Server Name Indication: the site's name, sent in plain text in the first TLS message, so a server hosting many sites knows which certificate to show.",
  },
  alpn: {
    term: "ALPN",
    def: "The part of the TLS handshake where browser and server agree which protocol comes next, such as HTTP/2 (h2) or HTTP/1.1.",
  },
  "key-exchange": {
    term: "Key exchange",
    def: "How two machines agree on a secret key over a network anyone can watch. Each sends a public half; only they can combine the halves into the key.",
  },
  "certificate-authority": {
    term: "Certificate authority",
    def: "An organisation browsers trust to vouch that a certificate really belongs to a domain, such as Let's Encrypt. Its own certificate is the root of the chain.",
  },
  "intermediate-certificate": {
    term: "Intermediate certificate",
    def: "The link between a site's certificate and a trusted root. The server is supposed to send it along with its own certificate.",
  },
  quic: {
    term: "QUIC",
    def: "A transport built on UDP that HTTP/3 runs on. It merges the connection setup and the TLS 1.3 handshake into a single round trip.",
  },
  "zero-rtt": {
    term: "0-RTT",
    def: "A TLS 1.3 option that lets a returning client send its request in the very first message. An attacker can replay that data, so it's only safe for requests that can be repeated.",
  },
  "idle-timeout": {
    term: "Idle timeout",
    def: "How long a side keeps an unused connection open before closing it. Both ends have one, and they rarely match.",
  },
  "load-balancer": {
    term: "Load balancer",
    def: "A server that sits in front of several copies of your app and spreads requests across them.",
  },
  "alt-svc": {
    term: "Alt-Svc",
    def: "A response header that tells the browser the same site is also available another way, for example over HTTP/3: alt-svc: h3=\":443\".",
  },
  "x-forwarded-for": {
    term: "X-Forwarded-For",
    def: "A request header that proxies use to pass on the client's address. Each proxy appends the address it saw, so it's a list, and its first entry can be faked.",
  },
  "hop-by-hop": {
    term: "Hop-by-hop header",
    def: "A header that describes one link of the chain, not the request itself, such as Connection. Every proxy removes it and sets its own.",
  },
  "cache-control": {
    term: "Cache-Control",
    def: "The header that says who may keep a copy of a response and for how long: public, private, max-age=60, no-store and so on.",
  },
  etag: {
    term: "ETag",
    def: "A version tag on a response. The browser sends it back in If-None-Match, and the server can reply 304 Not Modified instead of the whole body.",
  },
  "network-interface": {
    term: "Network interface",
    def: "One of a machine's connections to a network, each with its own address: the loopback, Wi-Fi, Ethernet, a VPN, or a container's virtual network card.",
  },
  loopback: {
    term: "Loopback",
    def: "A network interface that never leaves the machine. 127.0.0.1 (and ::1 in IPv6) always means “this very machine”, whichever machine you ask.",
  },
  "unspecified-address": {
    term: "0.0.0.0",
    def: "As a listening address: “every interface this machine has”. It isn't an address you can connect to; a server listening on it accepts connections arriving on any interface.",
  },
  "port-publishing": {
    term: "Port publishing",
    def: "Docker's -p 3000:3000: listen on a port of the host and forward each connection to a port on the container's own address.",
  },
  "snowflake-id": {
    term: "Snowflake ID",
    def: "A 64-bit number built from the current time, a machine number and a counter. Any server can make one without asking a database, and they sort roughly by time. Twitter made the idea popular.",
  },
  "bit-shift": {
    term: "Bit shift",
    def: "Sliding a number's bits left or right. Shifting left by 22 multiplies by 2^22 (4,194,304) and leaves 22 empty bits at the bottom for other data.",
  },
  "safe-integer": {
    term: "Safe integer",
    def: "A whole number a JavaScript number can hold exactly: up to 9,007,199,254,740,991 (2^53 − 1). Above that, some whole numbers can't be stored, and they round to a neighbour.",
  },
  bigint: {
    term: "BigInt",
    def: "JavaScript's whole-number type with no size limit, written with an n on the end: 42n. It never rounds, but it can't be mixed with ordinary numbers in maths.",
  },
  upsert: {
    term: "Upsert",
    def: "Update or insert: a write that adds the row if its key is new, and quietly replaces the old row if the key already exists. No error either way.",
  },
  registry: {
    term: "npm registry",
    def: "The server npm downloads packages from, registry.npmjs.org unless you change it. For every package it keeps one metadata document listing all its versions, plus one tarball per version.",
  },
  "version-range": {
    term: "Version range",
    def: "What package.json usually holds instead of a version. ^5.1.0 means 5.1.0 or any newer 5.x; ~5.1.0 means any newer 5.1.x. npm installs the newest version that matches.",
  },
  "transitive-dependency": {
    term: "Transitive dependency",
    def: "A package you never asked for, installed because a package you did ask for needs it, or needs something that needs it, and so on down the tree.",
  },
  tarball: {
    term: "Tarball",
    def: "A compressed .tgz archive holding the files of one version of one package. It's what npm actually downloads and unpacks.",
  },
  integrity: {
    term: "Integrity hash",
    def: "A sha512 fingerprint of a tarball's bytes, written into the lockfile. npm recomputes it after every download and refuses a file that doesn't match.",
  },
  lockfile: {
    term: "Lockfile",
    def: "package-lock.json, or pnpm-lock.yaml for pnpm: the exact version, download address and integrity hash of every package in the tree, so the next install builds the same tree.",
  },
  "install-script": {
    term: "Install script",
    def: "A command a package asks to run while it's being installed (preinstall, install or postinstall), often to download or compile a native binary. It runs with your user's permissions.",
  },
  "peer-dependency": {
    term: "Peer dependency",
    def: "A package saying “I work with your copy of X” instead of bringing its own, as react-dom does with react. If the versions disagree, npm stops with ERESOLVE.",
  },
  hoisting: {
    term: "Hoisting",
    def: "Putting a dependency in the top-level node_modules instead of inside the package that needs it, so that everyone who needs that version can share one copy.",
  },
  "phantom-dependency": {
    term: "Phantom dependency",
    def: "A package your code requires without listing it in package.json. It only works because something else installed it, in a place your code happens to search.",
  },
  symlink: {
    term: "Symbolic link",
    def: "A file-system entry that points to another path, like a shortcut that programs follow automatically. On Windows, pnpm uses junctions, a kind of folder link.",
  },
  "hard-link": {
    term: "Hard link",
    def: "A second name for the same file on disk. Both names share one copy of the bytes, so the file takes up space only once, however many names it has.",
  },
  "content-addressable-store": {
    term: "Content-addressable store",
    def: "A folder that stores each file under a name made from a hash of its contents. Identical files, from any package or any project, are stored exactly once.",
  },
  "reverse-proxy": {
    term: "Reverse proxy",
    def: "A server in front of your app that receives requests meant for it, passes them on, and sends the answers back. Nginx is the common one.",
  },
  "forward-proxy": {
    term: "Forward proxy",
    def: "A proxy that works for the client side: your browser or your company's network sends outgoing requests through it. A reverse proxy works for the server side.",
  },
  upstream: {
    term: "Upstream",
    def: "Nginx's word for the server it passes requests on to. Usually that's your app.",
  },
  websocket: {
    term: "WebSocket",
    def: "A connection that starts as an ordinary HTTP request, then stays open so that either side can send messages at any time.",
  },
  "health-check": {
    term: "Health check",
    def: "How a load balancer decides whether a server should get traffic: a test request it sends on a timer (active), or watching real requests fail (passive).",
  },
  "round-robin": {
    term: "Round robin",
    def: "Taking turns: the first request goes to server 1, the next to server 2, and so on, without looking at how busy each server is.",
  },
  "least-connections": {
    term: "Least connections",
    def: "Sending each new request to the server with the fewest requests in progress, so a slow or busy server automatically gets less work.",
  },
  "sticky-session": {
    term: "Sticky session",
    def: "A load balancer setting that sends the same user to the same server every time, usually by setting a cookie on the first response.",
  },
  edge: {
    term: "Edge server",
    def: "A CDN server close to the user. It answers from its own cached copy when it has a usable one, and asks your server when it doesn't.",
  },
  "origin-server": {
    term: "Origin server",
    def: "In CDN terms, your own server: the place the CDN fetches a page from when its copy is missing or too old.",
  },
  "cache-key": {
    term: "Cache key",
    def: "What a cache uses to decide whether two requests want the same thing. Usually the host and the path, sometimes the query string and a few headers too.",
  },
  purge: {
    term: "Purge",
    def: "Telling a CDN to throw away its copies of some URLs right now, instead of waiting for them to expire.",
  },
  immutable: {
    term: "immutable",
    def: "A Cache-Control instruction: this file will never change at this address, so don't even ask. Meant for files whose names contain a hash of their contents.",
  },
  "s-maxage": {
    term: "s-maxage",
    def: "Like max-age, but only for shared caches such as CDNs. It lets the CDN keep a copy for a different time than browsers do.",
  },
  "age-header": {
    term: "Age",
    def: "A response header saying how many seconds ago the cache got its copy from the origin. Age: 0 means fresh from your server.",
  },
  revalidation: {
    term: "Revalidation",
    def: "Asking the server “has this changed since my copy?”, with If-None-Match or If-Modified-Since. If it hasn't, the answer is 304 Not Modified, with no body.",
  },
  "container-image": {
    term: "Container image",
    def: "A read-only package of files, stored as layers, plus settings such as the command to run and the user to run it as. Every container starts from one.",
  },
  container: {
    term: "Container",
    def: "An ordinary Linux process (and its children) started from an image, with its own view of the machine and limits on what it may use. It lives exactly as long as its first process.",
  },
  "image-layer": {
    term: "Layer",
    def: "One archive of file changes in an image: files added, changed or deleted by one build step. Layers stack to form the container's filesystem, and identical layers are shared between images.",
  },
  digest: {
    term: "Digest",
    def: "A sha256 fingerprint of exact bytes, such as sha256:6a3df7…. A tag like latest can move to new content; a digest never can.",
  },
  "docker-daemon": {
    term: "Docker daemon",
    def: "dockerd, the background service that builds images and runs containers. The docker command is only a client that sends it API requests.",
  },
  "pid-1": {
    term: "PID 1",
    def: "The first process in a PID namespace: in a container, your main command. When it exits, the container stops, and the kernel ignores any signal PID 1 hasn't installed a handler for.",
  },
  "exit-code": {
    term: "Exit code",
    def: "The number a process returns when it ends. 0 means success. 128 plus a signal number means it was killed by that signal: 137 is SIGKILL (9), 143 is SIGTERM (15).",
  },
  sigterm: {
    term: "SIGTERM",
    def: "The polite signal asking a process to finish up and exit. docker stop sends it first, then SIGKILL, which can't be caught or ignored, when the grace period runs out.",
  },
  sbom: {
    term: "SBOM",
    def: "Software Bill of Materials: a machine-readable list of every package inside an image, often attached to the image as an attestation.",
  },
  namespace: {
    term: "Namespace",
    def: "A Linux kernel feature that gives a process its own copy of one kind of thing: process IDs, network interfaces, mounts, hostname. Processes in different namespaces see different worlds.",
  },
  cgroup: {
    term: "cgroup",
    def: "Control group: a Linux kernel feature that limits and counts the CPU, memory and other resources a group of processes may use. Docker's --memory and --cpus are cgroup settings.",
  },
  "user-namespace": {
    term: "User namespace",
    def: "A namespace that maps user IDs, so root inside can be an unprivileged user outside. Docker doesn't use one by default: uid 0 in a container is uid 0 on the host.",
  },
  "linux-capabilities": {
    term: "Capabilities",
    def: "Root's powers split into about forty separate permissions, such as changing file owners or binding low ports. Docker gives containers 14 of them by default.",
  },
  seccomp: {
    term: "seccomp",
    def: "A Linux filter on system calls. Docker's default profile blocks calls a normal app never needs, such as creating new user namespaces, even for root.",
  },
  "oom-kill": {
    term: "OOM kill",
    def: "Out Of Memory kill: the kernel ending a process because its cgroup reached its memory limit. The process gets SIGKILL, so it can't log anything first.",
  },
  "build-cache": {
    term: "Build cache",
    def: "The layers BuildKit kept from earlier builds, each filed under a key made from the step's instruction, its parent layer and, for COPY and ADD, the checksums of the files it copies.",
  },
  "build-context": {
    term: "Build context",
    def: "The files docker build sends to the builder, usually the folder you run it in, minus whatever .dockerignore excludes. COPY can only see these files.",
  },
  dockerignore: {
    term: ".dockerignore",
    def: "A file listing paths to leave out of the build context, like .gitignore for docker build. Excluded files are never sent and can never invalidate a COPY.",
  },
  "cache-mount": {
    term: "Cache mount",
    def: "RUN --mount=type=cache: a folder that BuildKit keeps between builds but never puts in the image, such as npm's download cache.",
  },
  "build-arg": {
    term: "Build argument",
    def: "An ARG value passed with --build-arg. RUN steps see it as an environment variable, changing it invalidates them, and it's recorded in the image's history.",
  },
  "base-image": {
    term: "Base image",
    def: "The image named in FROM. Everything in it ships in your image, used or not, so its size is the floor of yours.",
  },
  "multi-stage-build": {
    term: "Multi-stage build",
    def: "A Dockerfile with several FROM lines. Earlier stages build things; the final stage copies in only the results, leaving compilers and dev dependencies behind.",
  },
  distroless: {
    term: "Distroless",
    def: "Images that contain an app's runtime and the libraries it needs, with no shell and no package manager. Smaller and harder to break into, and harder to debug.",
  },
  musl: {
    term: "musl",
    def: "The C library Alpine uses instead of glibc. Programs compiled against one usually can't run on the other.",
  },
  whiteout: {
    term: "Whiteout",
    def: "A marker in a layer saying “this file is deleted”. It hides the file from the container, but the bytes still sit in the earlier layer and still ship.",
  },
  "bridge-network": {
    term: "Bridge network",
    def: "Docker's default kind of network: a virtual switch on the host that connects containers to each other and, through NAT, to the outside.",
  },
  veth: {
    term: "veth pair",
    def: "Two virtual network interfaces joined like the ends of a cable. Docker puts one end inside the container as eth0 and plugs the other into the bridge.",
  },
  nat: {
    term: "NAT",
    def: "Network Address Translation: rewriting a packet's address on the way through. Docker uses it to send container traffic out under the host's address, and to forward published ports in.",
  },
  "embedded-dns": {
    term: "Embedded DNS",
    def: "The DNS server Docker runs for user-defined networks, reached at 127.0.0.11 inside each container. It answers container and service names, and forwards everything else.",
  },
  "network-alias": {
    term: "Network alias",
    def: "An extra DNS name for a container on one network. Give several containers the same alias and the name returns all of their addresses.",
  },
  "writable-layer": {
    term: "Writable layer",
    def: "The thin layer on top of the image where a container's changes go. It survives stop and start, and is deleted with the container.",
  },
  volume: {
    term: "Volume",
    def: "Storage that Docker manages outside any container's layers, under /var/lib/docker/volumes. It outlives containers until you delete it.",
  },
  "bind-mount": {
    term: "Bind mount",
    def: "A folder from the host mounted into a container at a path. Both sides see the same files, and the host folder hides whatever the image had at that path.",
  },
  "anonymous-volume": {
    term: "Anonymous volume",
    def: "A volume Docker creates with a random 64-character name, for example for a VOLUME line in the image. Easy to lose track of, and it outlives the container unless you use --rm or -v.",
  },
  tmpfs: {
    term: "tmpfs",
    def: "A filesystem kept in memory. In a container, --tmpfs gives a fast scratch folder that disappears when the container stops.",
  },
  "container-healthcheck": {
    term: "Healthcheck",
    def: "A command Docker runs inside a container on a timer. Its exit code marks the container healthy or unhealthy; it's only as accurate as the command you choose.",
  },
  "compose-project": {
    term: "Compose project",
    def: "Everything one compose file creates, named after its folder unless you set -p: a network, volumes and containers called project-service-1, all labelled with the project name.",
  },
  "depends-on": {
    term: "depends_on",
    def: "Compose's start order. On its own it waits for the dependency's container to start; with condition: service_healthy it waits for its healthcheck to pass.",
  },
  "restart-policy": {
    term: "Restart policy",
    def: "What Docker does when a container's process exits: no, on-failure, always or unless-stopped. Handy for recovery, and good at hiding a crash loop.",
  },
} as const;

export type GlossaryId = keyof typeof glossary;
