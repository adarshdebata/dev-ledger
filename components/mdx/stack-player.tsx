"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, X } from "lucide-react";
import { inline } from "./inline";
import type { StackData, StackRow, StackTone } from "./stack-data";
import { PlayerControls, useStepPlayer } from "./step-player";

const EASE = [0.22, 1, 0.36, 1] as const;

const ROW: Record<StackTone, string> = {
  default: "border-line bg-card",
  ok: "border-ok/40 bg-ok-tint",
  bad: "border-bad/45 bg-bad-tint",
  warn: "border-warn/45 bg-warn-tint",
  muted: "border-line bg-bg-soft/60",
  teal: "border-teal-soft/50 bg-teal-tint",
};
const PILL: Record<StackTone, string> = {
  default: "border-accent-soft/50 text-accent",
  ok: "border-ok/50 text-ok",
  bad: "border-bad/50 text-bad",
  warn: "border-warn/50 text-warn",
  muted: "border-line-strong text-subtle",
  teal: "border-teal-soft/60 text-teal",
};
const BAR: Record<StackTone, string> = {
  default: "bg-accent-soft",
  ok: "bg-ok",
  bad: "bg-bad",
  warn: "bg-warn",
  muted: "bg-line-strong",
  teal: "bg-teal-soft",
};

function Row({ row, max }: { row: StackRow; max?: number }) {
  const tone = row.tone ?? "default";
  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: row.gone ? 0.5 : 1, y: 0 }}
      exit={{ opacity: 0, transition: { duration: 0.2 } }}
      transition={{ duration: 0.4, ease: EASE }}
      className={`rounded-lg border px-3 py-2 transition-colors duration-300 ${ROW[tone]}`}
    >
      <div className="flex items-center gap-3">
        <span className={`min-w-0 flex-1 truncate font-mono text-[12.5px] ${row.gone ? "text-subtle line-through" : "text-fg"}`}>{row.label}</span>
        {row.sizeLabel && <span className="shrink-0 font-mono text-[12px] text-muted tabular-nums">{row.sizeLabel}</span>}
        {row.badge && (
          <span className={`shrink-0 rounded-md border bg-card px-1.5 py-0.5 text-[11.5px] font-medium whitespace-nowrap ${PILL[row.badge.tone ?? "default"]}`}>
            {inline(row.badge.text)}
          </span>
        )}
      </div>
      {row.detail && <p className="mt-1 text-[12.5px] leading-snug text-muted">{inline(row.detail)}</p>}
      {row.size !== undefined && max && (
        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-line">
          <motion.div
            className={`h-full rounded-full ${BAR[tone === "default" || tone === "muted" ? "default" : tone]}`}
            initial={{ width: 0 }}
            animate={{ width: `${Math.max(0.6, Math.min(100, (row.size / max) * 100))}%` }}
            transition={{ duration: 0.7, ease: EASE }}
          />
        </div>
      )}
    </motion.li>
  );
}

function lineClass(line: string) {
  if (line.startsWith("! ")) return "text-bad";
  if (line.startsWith("# ")) return "text-subtle";
  if (line.startsWith("$ ")) return "text-muted";
  return "text-fg";
}

/** A stack of rows per step beside a terminal, one scenario at a time. Desktop and tablet only. */
export default function StackPlayer({ data }: { data: StackData }) {
  const [which, setWhich] = useState(0);
  const sc = data.scenarios[which];
  const p = useStepPlayer(sc.steps.length, { delay: 4200 });
  const s = p.step > 0 ? sc.steps[p.step - 1] : undefined;
  const rows = s ? s.rows : (sc.start ?? []);
  const most = Math.max(...data.scenarios.flatMap((x) => [x.start?.length ?? 0, ...x.steps.map((y) => y.rows.length)]));

  const pick = (i: number) => {
    setWhich(i);
    p.pause();
    p.jump(0);
  };

  return (
    <div
      role="group"
      aria-label={`${data.title}. Use Next and Back, or the arrow keys.`}
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") p.go(p.step + 1);
        if (e.key === "ArrowLeft") p.go(p.step - 1);
      }}
      className="overflow-hidden rounded-2xl border border-line bg-card outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
    >
      <div className="flex flex-wrap items-start gap-x-5 gap-y-3 border-b border-line bg-bg-soft/70 px-5 py-3">
        <div className="min-w-0 pt-1">
          <p className="text-[14px] font-semibold">{data.title}</p>
          <p className="font-mono text-[11.5px] text-subtle">{data.sub}</p>
        </div>
        {data.scenarios.length > 1 && (
          <div className="ml-auto flex max-w-full flex-wrap justify-end gap-1 rounded-xl border border-line bg-card p-1" role="group" aria-label="Scenario">
            {data.scenarios.map((x, i) => (
              <button
                key={x.id}
                type="button"
                aria-pressed={i === which}
                onClick={() => pick(i)}
                className={`rounded-lg px-2.5 py-1.5 text-[12.5px] font-medium whitespace-nowrap transition-colors ${i === which ? "bg-fg text-bg" : "text-muted hover:bg-bg-soft hover:text-fg"}`}
              >
                {x.label}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <div className="border-b border-line px-5 py-4 lg:border-r lg:border-b-0">
          <p className="eyebrow text-subtle">{data.rowsTitle}</p>
          {s?.meter && (
            <div className="mt-3">
              <div className="flex items-baseline justify-between gap-3 text-[12.5px]">
                <span className="text-muted">{s.meter.label}</span>
                <span className={`font-mono font-semibold tabular-nums ${s.meter.value >= s.meter.max ? "text-bad" : "text-fg"}`}>
                  {s.meter.value} / {s.meter.max} {s.meter.unit}
                </span>
              </div>
              <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-line">
                <motion.div
                  className={`h-full rounded-full ${s.meter.value >= s.meter.max ? "bg-bad" : "bg-accent-soft"}`}
                  initial={false}
                  animate={{ width: `${Math.min(100, (s.meter.value / s.meter.max) * 100)}%` }}
                  transition={{ duration: 0.7, ease: EASE }}
                />
              </div>
            </div>
          )}
          <ul className="mt-3 space-y-1.5" style={{ minHeight: `${most * 2.9}rem` }}>
            <AnimatePresence initial={false} mode="popLayout">
              {rows.map((r) => (
                <Row key={`${which}-${r.label}`} row={r} max={data.sizeMax} />
              ))}
            </AnimatePresence>
            {!rows.length && <li className="py-6 text-[13.5px] text-subtle">Press Next, or Play.</li>}
          </ul>
        </div>
        <div className="min-w-0 bg-code">
          <p className="border-b border-code-line px-5 py-2 font-mono text-[11px] text-subtle">{data.termTitle}</p>
          <div className="space-y-1 px-5 py-3 font-mono text-[11.5px] leading-relaxed" aria-live="polite">
            {(s?.term ?? []).map((line, i) => (
              <motion.p
                key={`${which}-${p.step}-${i}`}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.15 + i * 0.1 }}
                className={`break-words whitespace-pre-wrap ${lineClass(line)}`}
              >
                {line.startsWith("! ") ? line.slice(2) : line}
              </motion.p>
            ))}
            {!s?.term?.length && <p className="text-subtle">{s ? "(no output at this step)" : "…"}</p>}
          </div>
        </div>
      </div>

      <div className="border-t border-line px-5 py-4 md:min-h-[8.5rem]" aria-live="polite">
        <p className="eyebrow text-subtle">{s ? `Step ${p.step} of ${sc.steps.length} · ${s.title}` : sc.label}</p>
        <p className="mt-2 max-w-[62rem] text-[14.5px] leading-relaxed text-muted">{inline(s ? s.caption : sc.intro)}</p>
        {!s && <p className="mt-2 text-[13.5px] text-subtle">Press Next, or Play.{data.scenarios.length > 1 ? " Switch scenarios at the top." : ""}</p>}
        {s?.result && (
          <p
            className={`mt-3 inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 font-mono text-[13px] font-semibold ${
              s.result.ok ? "border-ok/40 bg-ok-tint text-ok" : "border-bad/40 bg-bad-tint text-bad"
            }`}
          >
            {s.result.ok ? <Check className="size-4 shrink-0" /> : <X className="size-4 shrink-0" />}
            {s.result.text}
          </p>
        )}
      </div>

      <PlayerControls step={p.step} last={sc.steps.length} playing={p.playing} onGo={p.go} onToggle={p.toggle} />
    </div>
  );
}
