import { useRef, useState } from "react";
import { trpc } from "../lib/trpc";
import { toast } from "sonner";
import {
  FileText,
  Upload,
  Trash2,
  Download,
  File,
  FileImage,
  FileSpreadsheet,
  Loader2,
  X,
} from "lucide-react";
import { isUploadWithinLimit, MAX_UPLOAD_LABEL } from "@shared/uploadLimits";

const DOC_TYPES = [
  { value: "rapport", label: "Rapport" },
  { value: "offerte", label: "Offerte" },
  { value: "factuur", label: "Factuur" },
  { value: "keuring", label: "Keuring" },
  { value: "foto", label: "Foto" },
  { value: "overig", label: "Overig" },
] as const;

function fileIcon(mime: string | null) {
  if (!mime) return <File className="w-4 h-4 text-slate-400" />;
  if (mime.startsWith("image/")) return <FileImage className="w-4 h-4 text-blue-400" />;
  if (mime.includes("pdf")) return <FileText className="w-4 h-4 text-red-400" />;
  if (mime.includes("sheet") || mime.includes("excel") || mime.includes("csv"))
    return <FileSpreadsheet className="w-4 h-4 text-green-500" />;
  return <File className="w-4 h-4 text-slate-400" />;
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
  return (bytes / (1024 * 1024)).toFixed(1) + " MB";
}

export default function DocumentsPanel({ propertyId, isAdmin, canUpload }: { propertyId: number; isAdmin: boolean; canUpload?: boolean }) {
  // canUpload: true for both admin and authenticated clients; defaults to isAdmin for backwards compat
  const uploadAllowed = canUpload !== undefined ? canUpload : isAdmin;
  const { data: docs = [], refetch } = trpc.documents.list.useQuery({ propertyId });
  const deleteDoc = trpc.documents.delete.useMutation({
    onSuccess: () => { toast.success("Document verwijderd"); refetch(); },
    onError: (e) => toast.error(e.message),
  });

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [docType, setDocType] = useState<string>("overig");
  const [docTitle, setDocTitle] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [showForm, setShowForm] = useState(false);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!isUploadWithinLimit(file.size)) {
      toast.error(`Bestand mag maximaal ${MAX_UPLOAD_LABEL} zijn`);
      return;
    }
    setSelectedFile(file);
    if (!docTitle) setDocTitle(file.name.replace(/\.[^.]+$/, ""));
    setShowForm(true);
  };

  const handleUpload = async () => {
    if (!selectedFile) return;
    setUploading(true);
    try {
      const form = new FormData();
      form.append("file", selectedFile);
      form.append("propertyId", String(propertyId));
      form.append("type", docType);
      form.append("title", docTitle || selectedFile.name);

      // Clients use /api/upload/client (no admin check); admins use /api/upload
      const uploadUrl = isAdmin ? "/api/upload" : "/api/upload/client";
      const res = await fetch(uploadUrl, { method: "POST", body: form, credentials: "include" });
      const contentType = res.headers.get("content-type") || "";
      const rawBody = await res.text();
      let data: { error?: string } = {};
      if (rawBody && contentType.includes("application/json")) {
        try {
          data = JSON.parse(rawBody) as { error?: string };
        } catch {
          data = {};
        }
      }
      if (!res.ok) {
        if (res.status === 413) throw new Error(`Bestand te groot. Upload maximaal ${MAX_UPLOAD_LABEL}.`);
        throw new Error(data.error || "Upload mislukt. Probeer het opnieuw.");
      }
      if (!contentType.includes("application/json")) {
        console.warn("[API] Niet-JSON uploadresponse", {
          path: new URL(res.url).pathname,
          status: res.status,
          contentType,
        });
        throw new Error("De uploadservice gaf geen geldige bevestiging terug. Probeer het opnieuw.");
      }

      toast.success("Document geüpload");
      setSelectedFile(null);
      setDocTitle("");
      setDocType("overig");
      setShowForm(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
      refetch();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Upload mislukt");
    } finally {
      setUploading(false);
    }
  };

  const handleCancel = () => {
    setSelectedFile(null);
    setDocTitle("");
    setDocType("overig");
    setShowForm(false);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  return (
    <div className="space-y-4">
      {/* Upload area — admin and authenticated clients */}
      {uploadAllowed && (
        <div>
          {!showForm ? (
            <button
              onClick={() => fileInputRef.current?.click()}
              className="w-full flex items-center justify-center gap-2 border-2 border-dashed border-brand-light rounded-[1.25rem] py-6 text-sm text-brand-heading hover:border-brand-heading hover:text-brand-ink hover:bg-brand-light/40 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-heading focus-visible:ring-offset-2"
            >
              <Upload className="w-4 h-4" />
              Klik om een document te uploaden (max {MAX_UPLOAD_LABEL})
            </button>
          ) : (
            <div className="bg-brand-cream text-brand-text border border-brand-light rounded-[1.25rem] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  {selectedFile && fileIcon(selectedFile.type)}
                  <span className="text-sm font-medium text-slate-700 truncate max-w-xs">
                    {selectedFile?.name}
                  </span>
                  <span className="text-xs text-slate-400">
                    {selectedFile ? formatBytes(selectedFile.size) : ""}
                  </span>
                </div>
                <button onClick={handleCancel} className="text-brand-text hover:bg-brand-light hover:text-brand-ink rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-heading">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Titel</label>
                  <input
                    type="text"
                    value={docTitle}
                    onChange={(e) => setDocTitle(e.target.value)}
                    placeholder="Naam van het document"
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-heading focus:border-brand-heading"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Type</label>
                  <select
                    value={docType}
                    onChange={(e) => setDocType(e.target.value)}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-heading focus:border-brand-heading"
                  >
                    {DOC_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>{t.label}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex gap-2 justify-end">
                <button
                  onClick={handleCancel}
                  className="px-3 py-1.5 text-sm text-brand-heading border border-brand-heading rounded-full hover:bg-brand-hover hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-heading focus-visible:ring-offset-2"
                >
                  Annuleren
                </button>
                <button
                  onClick={handleUpload}
                  disabled={uploading}
                  className="px-3 py-1.5 text-sm bg-brand-deep text-white rounded-full hover:bg-brand-hover transition-colors disabled:opacity-60 flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-heading focus-visible:ring-offset-2"
                >
                  {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                  {uploading ? "Uploaden..." : "Uploaden"}
                </button>
              </div>
            </div>
          )}
          <input
            ref={fileInputRef}
            type="file"
            className="hidden"
            accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.jpg,.jpeg,.png,.gif,.zip"
            onChange={handleFileChange}
          />
        </div>
      )}

      {/* Documents list */}
      {docs.length === 0 ? (
        <div className="text-center py-8">
          <FileText className="w-8 h-8 text-slate-200 mx-auto mb-2" />
          <p className="text-sm text-slate-400">Nog geen documenten</p>
        </div>
      ) : (
        <div className="divide-y divide-slate-100">
          {docs.map((doc) => (
            <div key={doc.id} className="flex items-center gap-3 py-3">
              <div className="flex-shrink-0">{fileIcon(doc.mimeType)}</div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-slate-800 truncate">{doc.title}</p>
                <div className="flex items-center gap-2 mt-0.5">
                  <span className="text-xs text-slate-400 capitalize">
                    {DOC_TYPES.find((t) => t.value === doc.type)?.label || doc.type}
                  </span>
                  <span className="text-slate-300">·</span>
                  <span className="text-xs text-slate-400">
                    {new Date(doc.createdAt).toLocaleDateString("nl-NL")}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1 flex-shrink-0">
                <span className="p-1.5 text-slate-300 rounded-lg" title="Bestandsweergave tijdelijk geblokkeerd tijdens de beveiligingscontrole">
                  <Download className="w-4 h-4" />
                </span>
                {isAdmin && (
                  <span className="p-1.5 text-slate-300 rounded-lg" title="Verwijdering tijdelijk geblokkeerd totdat objectverwijdering en retentie aantoonbaar zijn gevalideerd">
                    <Trash2 className="w-4 h-4" />
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
