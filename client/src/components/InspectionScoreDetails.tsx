import { useState } from "react";
import { ChevronRight, Download, Loader2 } from "lucide-react";
import { trpc } from "../lib/trpc";
import { ScoreBar } from "./WoningScore";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./ui/dialog";
import { SCORE_CATEGORIES, buildScoreCategoryOverview, type ScoreCategoryKey } from "@shared/inspectionScoreDetails";

type Inspection = { id: number; propertyId: number; inspectionDate: Date; scoreInstallaties: number | null; scoreBouwkundig: number | null; scoreVeiligheid: number | null; scoreVochtVentilatie: number | null; scoreEnergie: number | null };
const statusLabels: Record<string, string> = { goed: "Goed volgens inspectie", aandacht: "Aandacht nodig", urgent: "Urgent volgens inspectie", onbekend: "Nog te controleren", nvt: "Niet van toepassing" };

export default function InspectionScoreDetails({ inspection, onReport }: { inspection: Inspection; onReport: () => void }) {
  const [selected, setSelected] = useState<ScoreCategoryKey | null>(null);
  const items = trpc.inspections.getItems.useQuery({ inspectionId: inspection.id }, { enabled: selected !== null, retry: false });
  const category = SCORE_CATEGORIES.find(c => c.key === selected);
  const overview = selected ? buildScoreCategoryOverview({ inspectionId: inspection.id, categoryKey: selected, items: items.data ?? [] }) : null;
  return (
    <>
      <p className="mt-4 text-xs text-slate-500">Tik op een onderdeel voor de toelichting uit deze inspectie. Bekijken is gratis.</p>
      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2" aria-label="Toelichting per scorecategorie">
        {SCORE_CATEGORIES.map(c => (
          <button key={c.key} type="button" onClick={() => setSelected(c.key)} aria-haspopup="dialog" aria-label={`${c.label}: bekijk toelichting`} className="min-h-16 rounded-xl border border-transparent p-3 text-left transition hover:border-brand-light hover:bg-brand-cream focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep">
            <ScoreBar score={inspection[c.scoreField]} label={c.label} />
            <span className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-brand-blue">Bekijk toelichting <ChevronRight className="h-3 w-3" aria-hidden="true" /></span>
          </button>
        ))}
      </div>
      <Dialog open={selected !== null} onOpenChange={open => { if (!open) setSelected(null); }}>
        <DialogContent className="max-h-[85svh] overflow-y-auto rounded-2xl border-brand-light bg-brand-cream p-5 sm:p-6">
          <DialogHeader className="pr-6 text-left">
            <DialogTitle>{category?.label}</DialogTitle>
            <DialogDescription>Uit de inspectie van {new Date(inspection.inspectionDate).toLocaleDateString("nl-NL")}. Dit is een beknopt overzicht, geen nieuwe beoordeling van de huidige toestand.</DialogDescription>
          </DialogHeader>
          {category && <ScoreBar score={inspection[category.scoreField]} label={category.label} />}
          {items.isLoading ? <p role="status" className="flex items-center gap-2 text-sm"><Loader2 className="h-4 w-4 animate-spin" />Inspectiegegevens laden…</p> : items.error ? (
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900"><p>De toelichting kon niet worden geladen. Er zijn geen credits afgeschreven.</p><Button variant="outline" className="mt-3" onClick={() => void items.refetch()}>Opnieuw proberen</Button></div>
          ) : overview?.total ? (
            <div className="space-y-3">
              <p className="text-sm text-slate-600">{overview.counts.urgent} urgent · {overview.counts.aandacht} aandacht · {overview.counts.onbekend} nog te controleren · {overview.counts.goed} goed · {overview.counts.nvt} niet van toepassing</p>
              <ul className="space-y-3">
                {overview.findings.map(f => <li key={f.id} className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className={`text-xs font-semibold ${f.answer === "urgent" ? "text-red-700" : f.answer === "aandacht" ? "text-amber-700" : "text-slate-600"}`}>{statusLabels[f.answer ?? "onbekend"]}</p>
                  <p className="mt-1 break-words text-sm font-semibold text-slate-800">{f.question}</p>
                  <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-600">{f.notes?.trim() || "Geen nadere toelichting vastgelegd bij dit punt."}</p>
                </li>)}
              </ul>
              {overview.moreCount > 0 && <p className="text-xs text-slate-500">Nog {overview.moreCount} punt{overview.moreCount === 1 ? "" : "en"} in het volledige inspectierapport.</p>}
              {(overview.counts.onbekend > 0 || selected === "veiligheid") && <p className="text-xs text-slate-600">Een ontbrekend of goed beoordeeld punt is geen garantie dat de woning nu veilig of vrij van gebreken is.</p>}
            </div>
          ) : <p className="rounded-xl border border-brand-light bg-white p-4 text-sm text-slate-600">Voor dit onderdeel zijn geen onderliggende bevindingen vastgelegd. Uit alleen het cijfer kunnen we niet afleiden wat er aan de hand is.</p>}
          <div className="border-t border-brand-light pt-4">
            <p className="text-sm leading-relaxed text-slate-600">Bekijk het volledige inspectierapport voor alle vastgelegde aandachtspunten en onderhoudstoelichtingen.</p>
            <Button type="button" className="mt-3 w-full gap-2" onClick={() => { setSelected(null); onReport(); }}><Download className="h-4 w-4" />Download rapport — 4 credits</Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
