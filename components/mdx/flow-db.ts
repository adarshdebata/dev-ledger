import type { FlowData } from "./flow-data";

/**
 * Request-flow scenarios for the database week. Every plan, count, timing and log line is real:
 * PostgreSQL 18.7 (postgres:18-alpine) in Docker Desktop 4.94 on a Windows laptop, December 2026,
 * with a table of 1,000,000 orders (7,470 pages of 8 KB) and 50,000 customers.
 */

/* ------------------------------------------------------------------ one SELECT */

export const QUERY: FlowData = {
  title: "One SELECT, from your app to the pages and back",
  sub: "PostgreSQL 18.7 · orders: 1,000,000 rows in 7,470 pages · no index on customer_id",
  logTitle: "What Postgres reported",
  actors: [
    { id: "app", label: "Your app", sub: "node-postgres", icon: "server" },
    { id: "backend", label: "Backend process", sub: "one per connection", icon: "database" },
    { id: "buffers", label: "Shared buffers", sub: "128 MB page cache", icon: "memory" },
    { id: "disk", label: "Table file", sub: "orders: 7,470 pages", icon: "disk" },
  ],
  scenarios: [
    {
      id: "cold",
      label: "First run",
      intro:
        "Postgres was just restarted, so its cache is empty. One customer has 17 orders. Watch how much work it takes to find them when nothing points to them.",
      steps: [
        {
          title: "The query arrives at its own process",
          caption:
            "Postgres starts a separate process for every connection, and that process does everything for every query sent on it. The query arrives as plain text.",
          msgs: [{ from: "app", to: "backend", label: "SELECT … WHERE customer_id = 4242" }],
          badges: { backend: { text: "PID 125" } },
          log: ["$ ps -o pid,args   # inside the container", "125 postgres: postgres shop 127.0.0.1(38300) SELECT"],
        },
        {
          title: "Parse: is this valid SQL?",
          caption:
            "The parser checks only the grammar: keywords, commas, brackets. It doesn't know your tables yet. A typo stops the query right here, before a single page is read.",
          msgs: [{ from: "backend", to: "backend", label: "parse" }],
          log: ["# grammar OK. A typo would stop here:", 'ERROR:  syntax error at or near "SELEC"', 'ERROR:  syntax error at or near "order"   # FROM order: ORDER is a keyword'],
        },
        {
          title: "Analyze: do these names exist?",
          caption:
            "Now every name is looked up in Postgres's own catalog: `orders` is a table, `customer_id` is an integer column. A misspelled column fails here, often with a hint.",
          msgs: [{ from: "backend", to: "backend", label: "look up names" }],
          log: ["# orders → a table; customer_id → integer. A wrong name stops here:", 'ERROR:  column "idd" does not exist', 'HINT:  Perhaps you meant to reference the column "orders.id".'],
        },
        {
          title: "Plan: guess the rows, pick a way",
          caption:
            "The planner reads its statistics: about 1,000,000 rows in 7,470 pages, 48,048 different customers. So it expects about 21 rows. With no index on `customer_id`, the only way is to read every page, so it splits the job between itself and two helper processes.",
          msgs: [{ from: "backend", to: "backend", label: "plan: expect 21 rows" }],
          badges: { backend: { text: "Parallel Seq Scan · 2 workers" } },
          log: ["Gather  (cost=1000.00..13680.43 rows=21 width=22)", "  Workers Planned: 2", "  ->  Parallel Seq Scan on orders  (cost=0.00..12678.33 rows=9 width=22)", "        Filter: (customer_id = 4242)"],
        },
        {
          title: "Execute: ask for every page",
          caption:
            "The executor asks the cache for each page. After the restart it was empty, so every page had to come from outside Postgres: 7,470 reads, 58 MB.",
          msgs: [
            { from: "backend", to: "buffers", label: "pages 0 … 7469?" },
            { from: "buffers", to: "disk", label: "miss: read 7,470 pages", tone: "warn" },
            { from: "disk", to: "buffers", label: "58 MB" },
          ],
          badges: { buffers: { text: "hit 0 · read 7,470", tone: "warn" } },
          log: ["Buffers: shared read=7470"],
        },
        {
          title: "Check every row, keep 17",
          caption:
            "Each of the three processes checks about a third of the million rows against the WHERE clause and throws away the rest: 999,983 rows read for nothing. The 17 that match go back to your app, in whatever order the three processes found them.",
          msgs: [{ from: "backend", to: "app", label: "17 rows", tone: "ok" }],
          badges: { backend: { text: "999,983 rows thrown away", tone: "warn" } },
          log: [
            "Gather  (… rows=21 …) (actual time=20.352..90.108 rows=17.00 loops=1)",
            "  ->  Parallel Seq Scan on orders (actual … rows=5.67 loops=3)",
            "        Rows Removed by Filter: 333328",
            "Execution Time: 90.147 ms",
          ],
          result: { ok: true, text: "17 rows · 7,470 pages read · 90 ms" },
        },
      ],
    },
    {
      id: "warm",
      label: "Run it again",
      intro: "The same query, straight after the first run. You'd expect every page to come from the cache now. Most of them didn't.",
      steps: [
        {
          title: "Same text, same plan",
          caption: "Nothing about the query changed, so the planner makes the same choice: read every page, in three processes.",
          msgs: [
            { from: "app", to: "backend", label: "SELECT … WHERE customer_id = 4242" },
            { from: "backend", to: "backend", label: "plan: Parallel Seq Scan" },
          ],
        },
        {
          title: "Only 282 pages were in the cache",
          caption:
            "A table bigger than a quarter of the cache is scanned through a small ring of buffers that keeps getting reused, so one scan can't push everything else out of the cache. After two full scans, only 564 of the table's 7,470 pages were cached. The run was still faster, 57 ms, because the operating system had kept its own copy of the file in memory.",
          msgs: [
            { from: "backend", to: "buffers", label: "pages 0 … 7469?" },
            { from: "buffers", to: "disk", label: "read 7,188", tone: "warn" },
            { from: "buffers", to: "backend", label: "hit 282", tone: "ok" },
          ],
          badges: { buffers: { text: "hit 282 · read 7,188", tone: "warn" } },
          log: ["Buffers: shared hit=282 read=7188", "Execution Time: 56.930 ms", "# pages of orders in shared buffers afterwards: 564"],
        },
        {
          title: "Load the whole table into the cache",
          caption:
            "`pg_prewarm('orders')` reads every page into shared buffers. Now the scan is all hits. On our laptop it wasn't any faster, because the reads had come from the operating system's memory anyway. On a server where the table isn't in any memory, each read is a trip to the disk, and that's where hits pay off.",
          msgs: [
            { from: "backend", to: "buffers", label: "pages 0 … 7469?" },
            { from: "buffers", to: "backend", label: "hit 7,470", tone: "ok" },
          ],
          badges: { buffers: { text: "hit 7,470 · read 0", tone: "ok" } },
          log: ["SELECT pg_prewarm('orders');   -- 7470", "Buffers: shared hit=7470"],
          result: { ok: true, text: "every page from the cache, still every page read" },
        },
      ],
    },
    {
      id: "limit",
      label: "LIMIT vs ORDER BY",
      intro: "Two queries that both return 10 rows. One reads 3 pages, the other reads all 7,470.",
      steps: [
        {
          title: "LIMIT 10: stop after ten rows",
          caption:
            "The executor pulls rows one at a time from the bottom of the plan. Limit simply stops pulling after the tenth row, so the scan stops too, three pages in.",
          msgs: [
            { from: "app", to: "backend", label: "SELECT * FROM orders LIMIT 10" },
            { from: "backend", to: "buffers", label: "pages 0, 1, 2" },
            { from: "backend", to: "app", label: "10 rows", tone: "ok" },
          ],
          badges: { buffers: { text: "read 3" } },
          log: ["Limit  (actual time=0.810..0.919 rows=10.00 loops=1)", "  Buffers: shared read=3", "  ->  Seq Scan on orders (actual … rows=10.00 loops=1)", "Execution Time: 1.364 ms"],
          result: { ok: true, text: "10 rows · 3 pages · 1.4 ms" },
        },
        {
          title: "ORDER BY amount DESC LIMIT 10: read everything first",
          caption:
            "The ten biggest amounts could be on any page, so Postgres can't return the first row until it has seen every row. It keeps only the best ten while it reads (a top-N heapsort in 25 kB of memory), but it still reads all 7,470 pages.",
          msgs: [
            { from: "app", to: "backend", label: "… ORDER BY amount DESC LIMIT 10" },
            { from: "backend", to: "buffers", label: "pages 0 … 7469", tone: "warn" },
            { from: "backend", to: "app", label: "10 rows" },
          ],
          badges: { backend: { text: "top-N heapsort · 25 kB" }, buffers: { text: "all 7,470 pages", tone: "warn" } },
          log: ["Limit  (actual time=321.866..326.815 rows=10.00 loops=1)", "  ->  Gather Merge", "        ->  Sort", "              Sort Method: top-N heapsort  Memory: 25kB", "              ->  Parallel Seq Scan on orders (… loops=3)", "Execution Time: 327.708 ms"],
          result: { ok: false, text: "10 rows · 7,470 pages · 328 ms" },
        },
      ],
    },
    {
      id: "stats",
      label: "No statistics",
      intro:
        "A copy of the same million orders, loaded a moment ago and not analyzed yet. Same data, but the planner knows nothing about it, so it has to guess.",
      steps: [
        {
          title: "The planner guesses",
          caption:
            "With no statistics, Postgres guesses twice. From the file's size it reckons the table holds about 635,000 rows, and it assumes an equality condition matches half a percent of them. So it expects 3,175 paid orders: few enough that splitting the scan across parallel workers looks cheap.",
          msgs: [
            { from: "app", to: "backend", label: "SELECT * … WHERE status = 'paid'" },
            { from: "backend", to: "backend", label: "plan: expect 3,175 rows" },
          ],
          badges: { backend: { text: "no statistics yet", tone: "warn" } },
          log: ["# pg_class: relpages 0, reltuples -1 (never analyzed)", "Gather  (cost=1000.00..12094.53 rows=3175 width=68)", "  Workers Planned: 2"],
        },
        {
          title: "899,674 rows show up",
          caption:
            "Nine in ten orders are paid. Every one of those 899,674 rows has to travel from the helper processes back through the Gather step to the one process that answers your app. The plan was built for 3,175.",
          msgs: [
            { from: "backend", to: "buffers", label: "pages 0 … 7469" },
            { from: "backend", to: "app", label: "899,674 rows", tone: "warn" },
          ],
          badges: { backend: { text: "estimate 3,175 · actual 899,674", tone: "bad" } },
          log: ["Gather  (… rows=3175 …) (actual … rows=899674.00 loops=1)", "Execution Time: 305.521 ms"],
        },
        {
          title: "ANALYZE, and the plan changes",
          caption:
            "`ANALYZE` samples the table and stores real statistics. Now the planner expects 898,267 rows and skips the parallel workers, since shipping that many rows between processes costs more than it saves.",
          msgs: [
            { from: "backend", to: "backend", label: "ANALYZE orders_import" },
            { from: "backend", to: "backend", label: "plan: expect 898,267 rows" },
            { from: "backend", to: "app", label: "899,674 rows", tone: "ok" },
          ],
          badges: { backend: { text: "Seq Scan, no workers", tone: "ok" } },
          log: ["Seq Scan on orders_import  (cost=0.00..19970.00 rows=898267 width=31)", "  (actual time=0.021..168.488 rows=899674.00 loops=1)", "Execution Time: 220.064 ms"],
          result: { ok: true, text: "a good guess, a better plan: 306 → 220 ms" },
        },
      ],
    },
  ],
};

/* ------------------------------------------------------------------ two requests, one row */

const A_SEL = "A: SELECT balance FROM accounts WHERE id = 1  → 1000.00";
const B_SEL = "B: SELECT balance FROM accounts WHERE id = 1  → 1000.00";

export const SAME_ROW: FlowData = {
  title: "Two withdrawals from one account",
  sub: "PostgreSQL 18.7 · accounts: id 1, balance 1000.00 · node-postgres 8.23, two connections",
  logTitle: "What each connection got back",
  actors: [
    { id: "a", label: "Request A", sub: "withdraw 100", icon: "server" },
    { id: "db", label: "Postgres", sub: "accounts, row id 1", icon: "database" },
    { id: "b", label: "Request B", sub: "withdraw 200", icon: "server" },
  ],
  scenarios: [
    {
      id: "rmw",
      label: "Read, then write",
      intro:
        "A takes 100 and B takes 200 from an account holding 1,000. Each reads the balance, works out the new one in app code, and writes it back. Both run inside BEGIN … COMMIT, at Postgres's default isolation level. The right answer is 700.",
      steps: [
        {
          title: "A reads the balance",
          caption: "A plain SELECT. It takes no lock and waits for nothing.",
          msgs: [
            { from: "a", to: "db", label: "SELECT balance" },
            { from: "db", to: "a", label: "1000.00" },
          ],
          badges: { a: { text: "has 1000 in memory" }, db: { text: "balance 1000" } },
          log: ["A: BEGIN", A_SEL],
        },
        {
          title: "B reads it too",
          caption: "Same row, same answer. Both requests now hold the same number, and neither knows the other exists.",
          msgs: [
            { from: "b", to: "db", label: "SELECT balance" },
            { from: "db", to: "b", label: "1000.00" },
          ],
          badges: { a: { text: "has 1000 in memory" }, db: { text: "balance 1000" }, b: { text: "has 1000 in memory" } },
          log: ["B: BEGIN", B_SEL],
        },
        {
          title: "A writes 900, and commits",
          caption: "1,000 − 100 = 900, worked out in A's code and sent as a plain value.",
          msgs: [{ from: "a", to: "db", label: "SET balance = 900 · COMMIT" }],
          badges: { a: { text: "done", tone: "ok" }, db: { text: "balance 900" }, b: { text: "has 1000 in memory", tone: "warn" } },
          log: ["A: UPDATE accounts SET balance = $1 WHERE id = 1   -- $1 = 900   [UPDATE 1]", "A: COMMIT"],
        },
        {
          title: "B writes 800, and commits",
          caption:
            "B's 800 came from the 1,000 it read before A's write. To Postgres it's just a number: there's nothing to check it against. A's withdrawal is gone, and both requests told their users it worked.",
          msgs: [{ from: "b", to: "db", label: "SET balance = 800 · COMMIT", tone: "bad" }],
          badges: { a: { text: "done", tone: "ok" }, db: { text: "balance 800", tone: "bad" }, b: { text: "done", tone: "ok" } },
          log: ["B: UPDATE accounts SET balance = $1 WHERE id = 1   -- $1 = 800   [UPDATE 1]", "B: COMMIT", "after: SELECT balance FROM accounts WHERE id = 1  → 800.00"],
          result: { ok: false, text: "800, not 700 · no error anywhere" },
        },
      ],
    },
    {
      id: "atomic",
      label: "balance = balance − x",
      intro:
        "The same two withdrawals, with the subtraction inside the UPDATE itself. This time A hasn't committed yet when B's UPDATE arrives.",
      steps: [
        {
          title: "A updates the row, and holds it",
          caption:
            "A's UPDATE writes a new version of the row, 900, that only A can see until it commits. Until then, A's transaction holds the row: nobody else may change it.",
          msgs: [{ from: "a", to: "db", label: "SET balance = balance − 100" }],
          badges: { a: { text: "idle in transaction" }, db: { text: "900, not committed · held by A", tone: "warn" } },
          log: ["A: BEGIN", "A: UPDATE accounts SET balance = balance - 100 WHERE id = 1   [UPDATE 1] 4.6 ms"],
        },
        {
          title: "B's UPDATE has to wait",
          caption:
            "Two writers can't change one row at once. B waits for A's transaction to finish. `pg_stat_activity` shows it: B is waiting on a lock, and `pg_blocking_pids` names A's process.",
          msgs: [{ from: "b", to: "db", label: "SET balance = balance − 200", tone: "warn" }],
          badges: { a: { text: "idle in transaction" }, db: { text: "held by A", tone: "warn" }, b: { text: "waiting", tone: "warn" } },
          log: [
            "watch: pid 280  A  idle in transaction  Client: ClientRead",
            "watch: pid 281  B  active  Lock: transactionid  blocked_by {280}",
          ],
        },
        {
          title: "A commits, and B carries on from 900",
          caption:
            "The moment A commits, B's UPDATE goes ahead, on the row's newest version: 900 − 200 = 700. B waited two seconds and got the right answer, because the arithmetic happened after the wait, inside Postgres.",
          msgs: [
            { from: "a", to: "db", label: "COMMIT" },
            { from: "db", to: "b", label: "row is now 900" },
          ],
          badges: { a: { text: "done", tone: "ok" }, db: { text: "balance 700", tone: "ok" }, b: { text: "done", tone: "ok" } },
          log: ["A: COMMIT", "B: UPDATE accounts SET balance = balance - 200 WHERE id = 1   [UPDATE 1] 2053.9 ms", "after: SELECT balance FROM accounts WHERE id = 1  → 700.00"],
          result: { ok: true, text: "700 · B waited 2.05 s" },
        },
      ],
    },
    {
      id: "for-update",
      label: "SELECT … FOR UPDATE",
      intro:
        "Sometimes code really must read the balance and decide something before it writes. Then lock the row as you read it.",
      steps: [
        {
          title: "A reads, and locks the row",
          caption: "`FOR UPDATE` makes the SELECT take the same row lock an UPDATE would. A now owns the row until it commits or rolls back.",
          msgs: [
            { from: "a", to: "db", label: "SELECT balance … FOR UPDATE" },
            { from: "db", to: "a", label: "1000.00" },
          ],
          badges: { a: { text: "has 1000" }, db: { text: "locked by A", tone: "warn" } },
          log: ["A: BEGIN", "A: SELECT balance FROM accounts WHERE id = 1 FOR UPDATE  → 1000.00"],
        },
        {
          title: "B's read has to wait",
          caption: "B asks for the same lock, so even its SELECT waits. It can't read a number that's about to change.",
          msgs: [{ from: "b", to: "db", label: "SELECT balance … FOR UPDATE", tone: "warn" }],
          badges: { a: { text: "has 1000" }, db: { text: "locked by A", tone: "warn" }, b: { text: "waiting", tone: "warn" } },
          log: ["B: BEGIN", "B: SELECT balance FROM accounts WHERE id = 1 FOR UPDATE   … waiting"],
        },
        {
          title: "A writes 900 and commits; B gets 900",
          caption: "When A commits, B's SELECT returns, with the balance as it is now.",
          msgs: [
            { from: "a", to: "db", label: "SET balance = 900 · COMMIT" },
            { from: "db", to: "b", label: "900.00" },
          ],
          badges: { a: { text: "done", tone: "ok" }, db: { text: "balance 900 · locked by B" }, b: { text: "has 900" } },
          log: ["A: UPDATE accounts SET balance = $1 WHERE id = 1   -- $1 = 900", "A: COMMIT", "B: SELECT balance FROM accounts WHERE id = 1 FOR UPDATE  → 900.00   1522.5 ms"],
        },
        {
          title: "B writes 700",
          caption: "B's code worked from the real balance, so its answer is right.",
          msgs: [{ from: "b", to: "db", label: "SET balance = 700 · COMMIT" }],
          badges: { a: { text: "done", tone: "ok" }, db: { text: "balance 700", tone: "ok" }, b: { text: "done", tone: "ok" } },
          log: ["B: UPDATE accounts SET balance = $1 WHERE id = 1   -- $1 = 700", "B: COMMIT", "after: SELECT balance FROM accounts WHERE id = 1  → 700.00"],
          result: { ok: true, text: "700 · B waited 1.5 s" },
        },
      ],
    },
    {
      id: "repeatable",
      label: "Repeatable Read",
      intro:
        "Both transactions start with `BEGIN ISOLATION LEVEL REPEATABLE READ`: each sees the database as it was at its first query, for the whole transaction.",
      steps: [
        {
          title: "Both read 1,000",
          caption: "Each transaction takes its snapshot at its first query. From now on, neither sees anything the other commits.",
          msgs: [
            { from: "a", to: "db", label: "SELECT balance" },
            { from: "b", to: "db", label: "SELECT balance" },
          ],
          badges: { a: { text: "snapshot: 1000" }, db: { text: "balance 1000" }, b: { text: "snapshot: 1000" } },
          log: [A_SEL, B_SEL],
        },
        {
          title: "A subtracts 100, and commits",
          caption: "A changes the row and commits. B's snapshot still says 1,000.",
          msgs: [{ from: "a", to: "db", label: "SET balance = balance − 100 · COMMIT" }],
          badges: { a: { text: "done", tone: "ok" }, db: { text: "balance 900" }, b: { text: "snapshot: 1000", tone: "warn" } },
          log: ["A: UPDATE accounts SET balance = balance - 100 WHERE id = 1   [UPDATE 1]", "A: COMMIT"],
        },
        {
          title: "B's UPDATE is refused",
          caption:
            "B tries to change a row that changed after its snapshot. Read Committed would quietly use the newer row; Repeatable Read refuses, because B's view of the data is out of date.",
          msgs: [
            { from: "b", to: "db", label: "SET balance = balance − 200" },
            { from: "db", to: "b", label: "ERROR 40001", tone: "bad" },
          ],
          badges: { a: { text: "done", tone: "ok" }, db: { text: "balance 900" }, b: { text: "error", tone: "bad" } },
          log: ["B: UPDATE accounts SET balance = balance - 200 WHERE id = 1", "B! ERROR:  could not serialize access due to concurrent update   (SQLSTATE 40001)", "B: ROLLBACK"],
        },
        {
          title: "B starts over",
          caption: "The error means: run the whole transaction again. The retry gets a fresh snapshot, sees 900 and writes 700. The retry is your code's job.",
          msgs: [{ from: "b", to: "db", label: "retry: SELECT → 900 · UPDATE · COMMIT" }],
          badges: { a: { text: "done", tone: "ok" }, db: { text: "balance 700", tone: "ok" }, b: { text: "done after 1 retry", tone: "ok" } },
          log: ["B: BEGIN ISOLATION LEVEL REPEATABLE READ", "B: SELECT balance FROM accounts WHERE id = 1  → 900.00", "B: UPDATE accounts SET balance = balance - 200 WHERE id = 1   [UPDATE 1]", "B: COMMIT", "after: SELECT balance FROM accounts WHERE id = 1  → 700.00"],
          result: { ok: true, text: "700 · one error, one retry" },
        },
      ],
    },
    {
      id: "last-seat",
      label: "The last seat",
      intro:
        "A show has 100 seats and 99 bookings. Two requests each count the bookings, see a free seat, and insert one. They insert different rows, so there's no row for a lock to protect.",
      steps: [
        {
          title: "Both count 99",
          caption: "Each request checks the rule in its own transaction: fewer than 100 booked, so book.",
          msgs: [
            { from: "a", to: "db", label: "SELECT count(*) → 99" },
            { from: "b", to: "db", label: "SELECT count(*) → 99" },
          ],
          badges: { a: { text: "99 < 100: book" }, db: { text: "99 booked" }, b: { text: "99 < 100: book" } },
          log: ['A: SELECT count(*) AS booked FROM bookings WHERE show_id = 1  → "99"', 'B: SELECT count(*) AS booked FROM bookings WHERE show_id = 1  → "99"'],
        },
        {
          title: "Read Committed or Repeatable Read: both get the seat",
          caption: "Two INSERTs of two new rows: nothing conflicts, nothing waits. Both commit. The rule each checked is broken by the two together.",
          msgs: [
            { from: "a", to: "db", label: "INSERT · COMMIT" },
            { from: "b", to: "db", label: "INSERT · COMMIT", tone: "bad" },
          ],
          badges: { a: { text: "booked", tone: "ok" }, db: { text: "101 booked", tone: "bad" }, b: { text: "booked", tone: "ok" } },
          log: ["A: INSERT INTO bookings (show_id, user_id) VALUES (1, 1001)   [INSERT 1]", "B: INSERT INTO bookings (show_id, user_id) VALUES (1, 1002)   [INSERT 1]", "A: COMMIT", "B: COMMIT", 'after: SELECT count(*) … → "101"   # the same with REPEATABLE READ'],
          result: { ok: false, text: "101 bookings for 100 seats" },
        },
        {
          title: "Serializable: the second COMMIT is refused",
          caption:
            "Serializable also tracks what each transaction read. A and B each read something the other then changed, so no one-at-a-time order could explain the result. Postgres cancels one of them, at COMMIT.",
          msgs: [
            { from: "a", to: "db", label: "INSERT · COMMIT" },
            { from: "b", to: "db", label: "INSERT · COMMIT" },
            { from: "db", to: "b", label: "ERROR 40001", tone: "bad" },
          ],
          badges: { a: { text: "booked", tone: "ok" }, db: { text: "100 booked", tone: "ok" }, b: { text: "error: retry", tone: "warn" } },
          log: [
            "B: COMMIT",
            "B! ERROR:  could not serialize access due to read/write dependencies among transactions   (SQLSTATE 40001)",
            "B! DETAIL:  Reason code: Canceled on identification as a pivot, during commit attempt.",
            "B! HINT:  The transaction might succeed if retried.",
            'after: SELECT count(*) … → "100"',
          ],
          result: { ok: true, text: "100 bookings · B must retry" },
        },
      ],
    },
  ],
};

/* ------------------------------------------------------------------ waiting for locks */

export const LOCKS: FlowData = {
  title: "Who is waiting for whom",
  sub: "PostgreSQL 18.7 · deadlock_timeout = 1s · node-postgres, one connection per session",
  logTitle: "pg_stat_activity, pg_locks and the errors",
  actors: [
    { id: "a", label: "First session", sub: "got there first", icon: "server" },
    { id: "db", label: "Postgres", sub: "locks and their queues", icon: "lock" },
    { id: "b", label: "Second session", sub: "waits for the first", icon: "server" },
    { id: "c", label: "Everyone else", sub: "waits in line", icon: "server" },
  ],
  scenarios: [
    {
      id: "forgotten",
      label: "A forgotten transaction",
      intro:
        "The first session updates account 1 and then does nothing: its code is waiting on something else, or forgot to commit on an error path. Two more requests want to update the same row.",
      steps: [
        {
          title: "The first session updates a row, then goes quiet",
          caption:
            "Its UPDATE finished in 8 ms, but its transaction is still open, so it still holds the row. `pg_stat_activity` calls this state *idle in transaction*.",
          msgs: [{ from: "a", to: "db", label: "BEGIN · UPDATE … WHERE id = 1" }],
          badges: { a: { text: "idle in transaction", tone: "warn" }, db: { text: "row 1 held by pid 314", tone: "warn" } },
          log: ["A: BEGIN", "A: UPDATE accounts SET balance = balance - 10 WHERE id = 1   [UPDATE 1] 7.9 ms"],
        },
        {
          title: "The second session waits for the first",
          caption:
            "Its UPDATE needs the same row, so it waits for the first session's whole transaction to end: a lock on the transaction ID. `pg_blocking_pids` names the first session.",
          msgs: [{ from: "b", to: "db", label: "UPDATE … WHERE id = 1", tone: "warn" }],
          badges: { a: { text: "idle in transaction", tone: "warn" }, db: { text: "row 1 held by pid 314", tone: "warn" }, b: { text: "Lock: transactionid", tone: "warn" } },
          log: ["who: pid 314  A  idle in transaction  Client: ClientRead   blocked_by {}", "who: pid 315  B  active  Lock: transactionid   blocked_by {314}"],
        },
        {
          title: "Everyone else waits behind the second",
          caption:
            "A third UPDATE of the same row queues behind the second one, so `pg_blocking_pids` names the *second* session, not the one that's really responsible. Follow the chain until you reach a session that isn't waiting for anything.",
          msgs: [{ from: "c", to: "db", label: "UPDATE … WHERE id = 1", tone: "warn" }],
          badges: {
            a: { text: "idle in transaction", tone: "warn" },
            db: { text: "queue: 315, then 316", tone: "warn" },
            b: { text: "Lock: transactionid", tone: "warn" },
            c: { text: "Lock: tuple · blocked by 315", tone: "warn" },
          },
          log: ["who: pid 316  C  active  Lock: tuple   blocked_by {315}", "LOG:  process 315 still waiting for ShareLock on transaction 288354 after 1000.131 ms", "DETAIL:  Process holding the lock: 314. Wait queue: 315."],
        },
        {
          title: "End the root, and the line moves",
          caption:
            "`pg_terminate_backend(314)` closes the first session's connection and rolls its transaction back. The two waiting UPDATEs go through at once. The first session's app finds out on its next query: its connection is gone.",
          msgs: [
            { from: "db", to: "a", label: "FATAL: terminated", tone: "bad" },
            { from: "db", to: "b", label: "UPDATE 1" },
            { from: "db", to: "c", label: "UPDATE 1" },
          ],
          badges: { a: { text: "disconnected", tone: "bad" }, db: { text: "row 1 free" }, b: { text: "done after 2.07 s", tone: "ok" }, c: { text: "done after 1.77 s", tone: "ok" } },
          log: [
            "admin: SELECT pg_terminate_backend(314)  → true",
            "A! FATAL:  terminating connection due to administrator command",
            "B: UPDATE accounts SET balance = balance - 20 WHERE id = 1   [UPDATE 1] 2073.3 ms",
            "C: UPDATE accounts SET balance = balance - 30 WHERE id = 1   [UPDATE 1] 1765.4 ms",
          ],
          result: { ok: true, text: "the root was idle; the waiters were fine" },
        },
      ],
    },
    {
      id: "alter",
      label: "ALTER TABLE in the queue",
      intro:
        "The first session is a report: it counted the orders and left its transaction open. The second is a deploy's migration, adding a column. Everyone else is the app, looking up one order by its primary key.",
      steps: [
        {
          title: "A report holds a light lock on the table",
          caption: "Every query locks the tables it reads, in the lightest mode, AccessShareLock, until its transaction ends. It blocks almost nothing.",
          msgs: [{ from: "a", to: "db", label: "BEGIN · SELECT count(*) FROM orders" }],
          badges: { a: { text: "report · idle in transaction" }, db: { text: "orders: AccessShareLock (report)" } },
          log: ["report: BEGIN", "report: SELECT count(*) FROM orders  → 1000000"],
        },
        {
          title: "The migration needs the whole table",
          caption:
            "`ALTER TABLE … ADD COLUMN` takes AccessExclusiveLock, the one mode that conflicts with everything, even a plain read. So it waits for the report to finish.",
          msgs: [{ from: "b", to: "db", label: "ALTER TABLE orders ADD COLUMN note text", tone: "warn" }],
          badges: { a: { text: "report · idle in transaction" }, db: { text: "AccessExclusiveLock wanted", tone: "warn" }, b: { text: "waiting for the report", tone: "warn" } },
          log: ["who: pid 319  report     idle in transaction   blocked_by {}", "who: pid 320  migration  active  Lock: relation   blocked_by {319}"],
        },
        {
          title: "Every new query lines up behind the migration",
          caption:
            "The app's lookups don't conflict with the report at all, only with the ALTER waiting ahead of them. Postgres doesn't let them jump the queue. Five one-row lookups are now waiting for a report.",
          msgs: [{ from: "c", to: "db", label: "5 × SELECT … WHERE id = 42", tone: "bad" }],
          badges: {
            a: { text: "report · idle in transaction" },
            db: { text: "queue: ALTER, then 5 SELECTs", tone: "bad" },
            b: { text: "waiting for the report", tone: "warn" },
            c: { text: "5 waiting · blocked by 320", tone: "bad" },
          },
          log: [
            "locks: report     AccessShareLock      granted",
            "locks: app1–app5  AccessShareLock      waiting",
            "locks: migration  AccessExclusiveLock  waiting",
            "who: pid 321  app1  active  Lock: relation   blocked_by {320}",
          ],
        },
        {
          title: "The report ends; everything runs at once",
          caption:
            "The ALTER itself takes milliseconds. It spent 3 seconds getting its lock, and each primary-key lookup waited 2.57 seconds for it. At hundreds of requests a second, every one of them would have joined that line.",
          msgs: [
            { from: "a", to: "db", label: "COMMIT" },
            { from: "db", to: "b", label: "ALTER TABLE" },
            { from: "db", to: "c", label: "5 rows" },
          ],
          badges: { a: { text: "done" }, db: { text: "orders: free" }, b: { text: "3,072 ms, nearly all waiting", tone: "warn" }, c: { text: "2.57 s each", tone: "bad" } },
          log: ["report: COMMIT", "migration: ALTER TABLE orders ADD COLUMN note text   [ALTER] 3072.4 ms", "app1: SELECT id, amount FROM orders WHERE id = 42   [SELECT 1] 2570.7 ms"],
          result: { ok: false, text: "one-row lookups: 2.57 s each" },
        },
        {
          title: "The same migration with lock_timeout = '1s'",
          caption:
            "Now the ALTER gives up after one second instead of waiting as long as the report runs, and the lookups behind it go through. The migration fails, and is simply run again later. The app barely notices.",
          msgs: [
            { from: "db", to: "b", label: "ERROR: lock timeout", tone: "bad" },
            { from: "db", to: "c", label: "5 rows" },
          ],
          badges: { a: { text: "report · idle in transaction" }, db: { text: "AccessShareLock (report)" }, b: { text: "failed: retry later", tone: "warn" }, c: { text: "0.7 s each", tone: "ok" } },
          log: ["migration: SET lock_timeout = '1s'", "migration! ERROR:  canceling statement due to lock timeout   (SQLSTATE 55P03) after 1004.3 ms", "app1: SELECT id, amount FROM orders WHERE id = 42   [SELECT 1] 704.2 ms"],
          result: { ok: true, text: "the migration fails fast; the app keeps going" },
        },
      ],
    },
    {
      id: "deadlock",
      label: "Deadlock",
      intro:
        "Two transfers at once: the first moves 100 from account 1 to account 2, the second moves 50 from account 2 to account 1. Each updates its source account first.",
      steps: [
        {
          title: "Each locks its first row",
          caption: "Both UPDATEs succeed: the first session holds account 1, the second holds account 2.",
          msgs: [
            { from: "a", to: "db", label: "UPDATE … WHERE id = 1" },
            { from: "b", to: "db", label: "UPDATE … WHERE id = 2" },
          ],
          badges: { a: { text: "holds account 1" }, db: { text: "1 → first · 2 → second" }, b: { text: "holds account 2" } },
          log: ["A: UPDATE accounts SET balance = balance - 100 WHERE id = 1   [UPDATE 1]", "B: UPDATE accounts SET balance = balance - 50 WHERE id = 2   [UPDATE 1]"],
        },
        {
          title: "Each wants the other's row",
          caption: "The first waits for account 2, held by the second. The second waits for account 1, held by the first. Neither can ever move: a deadlock.",
          msgs: [
            { from: "a", to: "db", label: "UPDATE … WHERE id = 2", tone: "warn" },
            { from: "b", to: "db", label: "UPDATE … WHERE id = 1", tone: "warn" },
          ],
          badges: { a: { text: "waits for second", tone: "warn" }, db: { text: "a cycle", tone: "bad" }, b: { text: "waits for first", tone: "warn" } },
          log: ["A: UPDATE accounts SET balance = balance + 100 WHERE id = 2   … waiting", "B: UPDATE accounts SET balance = balance + 50 WHERE id = 1   … waiting"],
        },
        {
          title: "After one second, Postgres breaks the cycle",
          caption:
            "Checking for cycles is expensive, so a waiting session only looks after `deadlock_timeout`, one second. It finds the cycle and cancels one transaction. The other gets its row and finishes.",
          msgs: [
            { from: "db", to: "a", label: "ERROR: deadlock detected", tone: "bad" },
            { from: "db", to: "b", label: "UPDATE 1" },
          ],
          badges: { a: { text: "rolled back: retry", tone: "bad" }, db: { text: "cycle broken" }, b: { text: "done", tone: "ok" } },
          log: [
            "A! ERROR:  deadlock detected   (SQLSTATE 40P01) after 1003.6 ms",
            "A! DETAIL:  Process 330 waits for ShareLock on transaction 288366; blocked by process 331.",
            "            Process 331 waits for ShareLock on transaction 288365; blocked by process 330.",
            "B: UPDATE accounts SET balance = balance + 50 WHERE id = 1   [UPDATE 1] 799.6 ms",
            "A: COMMIT   [ROLLBACK]",
          ],
          result: { ok: false, text: "one transfer cancelled: the app must retry it" },
        },
        {
          title: "The fix: always lock in the same order",
          caption:
            "Both transfers first lock both accounts with `SELECT … ORDER BY id FOR UPDATE`. Whoever comes second waits at the first row instead of grabbing the other one. No cycle can form.",
          msgs: [
            { from: "a", to: "db", label: "FOR UPDATE: 1, then 2 · transfer · COMMIT" },
            { from: "b", to: "db", label: "FOR UPDATE: 1, then 2 (waits)" },
          ],
          badges: { a: { text: "done", tone: "ok" }, db: { text: "950 · 550", tone: "ok" }, b: { text: "waited 0.5 s, done", tone: "ok" } },
          log: ["A: SELECT id FROM accounts WHERE id IN (1, 2) ORDER BY id FOR UPDATE", "B: SELECT id FROM accounts WHERE id IN (1, 2) ORDER BY id FOR UPDATE   … 515.5 ms", "after: account 1 = 950.00, account 2 = 550.00"],
          result: { ok: true, text: "both transfers applied, no deadlock" },
        },
      ],
    },
  ],
};
