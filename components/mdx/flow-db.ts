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
