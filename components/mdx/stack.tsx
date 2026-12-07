import { inline } from "./inline";
import { StackPlayer } from "./lazy";
import { BUILD, DATA, DIET, ISOLATION, type StackData } from "./stack-data";
import { INDEX, POOL, WAL } from "./stack-db";

/**
 * Stack scenarios. Laptops and tablets get the step-by-step player, wide on big screens;
 * phones and readers who prefer reduced motion get every scenario as numbered steps.
 */
export function StackFigure({ data }: { data: StackData }) {
  return (
    <figure className="not-prose my-10 md:motion-safe:breakout" data-wide>
      <div className="max-md:hidden motion-reduce:hidden">
        <StackPlayer data={data} />
      </div>
      <StackSteps data={data} />
    </figure>
  );
}

function StackSteps({ data }: { data: StackData }) {
  return (
    <div className="mx-auto max-w-[45rem] overflow-hidden rounded-2xl border border-line bg-card md:motion-safe:hidden">
      <div className="border-b border-line bg-bg-soft/70 px-4 py-3">
        <p className="text-[14px] font-semibold">{data.title}</p>
        <p className="font-mono text-[11.5px] text-subtle">{data.sub}</p>
      </div>
      {data.scenarios.map((sc) => (
        <section key={sc.id}>
          {data.scenarios.length > 1 && (
            <p className="border-b border-line bg-bg-soft/40 px-4 py-2 text-[13px] font-semibold tracking-wide text-muted uppercase">{sc.label}</p>
          )}
          <p className="border-b border-line px-4 py-3 text-[14px] leading-relaxed text-muted">{inline(sc.intro)}</p>
          <ol>
            {sc.steps.map((s, i) => (
              <li key={s.title} className="grid grid-cols-[2rem_minmax(0,1fr)] gap-3 border-b border-line px-4 py-3.5">
                <span className="grid size-8 place-items-center rounded-full border border-accent-soft/50 font-mono text-sm font-semibold text-accent">{i + 1}</span>
                <div className="min-w-0">
                  <p className="text-[15px] font-semibold text-fg">{s.title}</p>
                  <p className="mt-1 text-[14.5px] leading-relaxed text-muted">{inline(s.caption)}</p>
                  <ul className="mt-2 space-y-0.5 font-mono text-[12px] text-subtle">
                    {s.rows.map((r) => (
                      <li key={r.label} className={r.gone ? "line-through" : r.tone === "bad" ? "text-bad" : r.tone === "ok" ? "text-ok" : ""}>
                        {r.label}
                        {r.sizeLabel ? ` · ${r.sizeLabel}` : ""}
                        {r.badge ? ` · ${r.badge.text.replaceAll("`", "")}` : ""}
                      </li>
                    ))}
                  </ul>
                  {s.meter && (
                    <p className="mt-2 font-mono text-[12px] text-fg">
                      {s.meter.label}: {s.meter.value} / {s.meter.max} {s.meter.unit}
                    </p>
                  )}
                  {s.result && <p className={`mt-2 font-mono text-[12.5px] font-semibold ${s.result.ok ? "text-ok" : "text-bad"}`}>{s.result.text}</p>}
                </div>
              </li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}

export const IsolationStack = () => <StackFigure data={ISOLATION} />;
export const BuildStack = () => <StackFigure data={BUILD} />;
export const ImageStack = () => <StackFigure data={DIET} />;
export const DataStack = () => <StackFigure data={DATA} />;
export const IndexStack = () => <StackFigure data={INDEX} />;
export const WalStack = () => <StackFigure data={WAL} />;
export const PoolStack = () => <StackFigure data={POOL} />;
