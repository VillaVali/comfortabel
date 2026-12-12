import { useRef, useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { trpc } from "../lib/trpc";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./ui/dialog";
import { CREDIT_PRICES } from "@shared/credits";
import { toast } from "sonner";

export default function ScoreReportDownload({ propertyId, inspectionId, open, onOpenChange }: { propertyId: number; inspectionId: number; open: boolean; onOpenChange: (open: boolean) => void }) {
  const quote = trpc.scoreReports.quote.useQuery({ propertyId, inspectionId }, { enabled: open, retry: false, staleTime: 0 });
  const credits = trpc.credits.summary.useQuery(undefined, { enabled: open, retry: false });
  const utils = trpc.useUtils();
  const download = trpc.scoreReports.download.useMutation();
  const busy = useRef(false);
  const [localError, setLocalError] = useState("");
  // Preserve a failed/incomplete attempt across modal reopening; a successful user download starts a new intent.
  const intent = useRef<{ sourceHash: string; requestId: string } | null>(null);
  const price = CREDIT_PRICES.inspection_report_download;
  const enough = (credits.data?.availableCredits ?? 0) >= price;
  const retrying = intent.current?.sourceHash === quote.data?.sourceHash && intent.current !== null;

  const confirmDownload = async () => {
    if (busy.current || !quote.data || (!enough && !retrying)) return;
    busy.current = true;
    setLocalError("");
    if (intent.current?.sourceHash !== quote.data.sourceHash) intent.current = { sourceHash: quote.data.sourceHash, requestId: crypto.randomUUID() };
    try {
      const result = await download.mutateAsync({ propertyId, inspectionId, sourceHash: quote.data.sourceHash, requestId: intent.current.requestId, confirmedCredits: price });
      if (result.propertyId !== propertyId || result.inspectionId !== inspectionId || result.sourceHash !== quote.data.sourceHash || result.mimeType !== "application/pdf") throw new Error("De rapportgegevens passen niet bij deze inspectie.");
      const raw = atob(result.base64);
      if (!raw.startsWith("%PDF-")) throw new Error("Het rapportbestand is niet leesbaar. Probeer dezelfde aanvraag opnieuw.");
      const blob = new Blob([Uint8Array.from(raw, char => char.charCodeAt(0))], { type: result.mimeType });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = result.filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      intent.current = null;
      onOpenChange(false);
      toast.success("Inspectierapport gedownload", { description: result.idempotent ? "Deze aanvraag was al verwerkt; geen extra credits afgeschreven." : `${result.creditsCharged} credits gebruikt.` });
    } catch (error) {
      // Keep the request UUID: retry after an interrupted response must not debit again.
      setLocalError(error instanceof Error ? error.message : "Download niet afgerond. Probeer dezelfde aanvraag opnieuw.");
    } finally {
      busy.current = false;
      void utils.credits.summary.invalidate();
      void utils.credits.history.invalidate();
    }
  };

  return (
    <Dialog open={open} onOpenChange={next => { if (!busy.current) onOpenChange(next); }}>
      <DialogContent className="max-h-[85svh] overflow-y-auto rounded-2xl bg-brand-cream p-5 sm:p-6">
        <DialogHeader className="pr-6 text-left">
          <DialogTitle>Volledig inspectierapport downloaden</DialogTitle>
          <DialogDescription>De download hoort bij dezelfde inspectie als deze Woning Score. Het PDF-bestand wordt samengesteld uit de vastgelegde inspectiegegevens; het is geen kopie van een eventueel eerder aangeleverd rapportbestand.</DialogDescription>
        </DialogHeader>
        {quote.isLoading || credits.isLoading ? <p role="status" className="flex items-center gap-2 text-sm"><Loader2 className="h-4 w-4 animate-spin" />Rapport en credits controleren…</p> : quote.error || credits.error ? (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900"><p>Het rapport of creditsaldo is niet beschikbaar. Er is nog niets afgeschreven.</p><Button variant="outline" className="mt-3" onClick={() => { void quote.refetch(); void credits.refetch(); }}>Opnieuw controleren</Button></div>
        ) : quote.data && <>
          <p className="text-sm text-slate-600">{quote.data.sourceTitle}<br />Inspectie: {new Date(quote.data.inspectionDate).toLocaleDateString("nl-NL")}</p>
          <div className="rounded-xl border border-brand-light bg-white p-4 text-sm"><p className="font-semibold text-brand-heading">Kosten: {price} credits</p><p className="mt-1 text-slate-600">Beschikbaar: {credits.data?.availableCredits ?? 0} credits.</p><p className="mt-2 text-xs text-slate-500">Pas na uw bevestiging en succesvolle rapportopbouw worden credits afgeschreven. Dubbelklikken of dezelfde aanvraag opnieuw proberen kost geen extra credits.</p></div>
          {!enough && !retrying && <p role="alert" className="text-sm text-amber-800">U heeft onvoldoende credits voor deze download. De korte scoretoelichtingen blijven gratis beschikbaar.</p>}
          {localError && <div role="alert" className="break-words rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900"><p>{localError} Dezelfde aanvraag opnieuw proberen wordt niet dubbel afgeschreven.</p>{download.error?.data?.code === "CONFLICT" && <Button variant="outline" className="mt-2" onClick={() => { intent.current = null; setLocalError(""); download.reset(); void quote.refetch(); }}>Nieuwe rapportversie controleren</Button>}</div>}
          <Button type="button" onClick={() => void confirmDownload()} disabled={(!enough && !retrying) || download.isPending} className="w-full gap-2" aria-busy={download.isPending}>
            {download.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            {download.isPending ? "Rapport wordt opgebouwd…" : `Bevestig en download — ${price} credits`}
          </Button>
        </>}
      </DialogContent>
    </Dialog>
  );
}
