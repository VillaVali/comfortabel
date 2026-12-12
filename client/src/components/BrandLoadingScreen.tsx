/** Presentation only: never changes authentication, navigation or loading timing. */
export default function BrandLoadingScreen() {
  return (
    <div className="min-h-screen min-h-[100svh] bg-brand-cream text-brand-text flex items-center justify-center px-6" data-brand-loading>
      <div className="flex flex-col items-center gap-6 text-center" role="status" aria-live="polite" aria-busy="true">
        <img
          src="/brand/comfortabel-logo.png"
          alt="Comfortabel"
          width={1772}
          height={591}
          fetchPriority="high"
          className="h-auto w-[260px] max-w-full object-contain"
        />
        <span aria-hidden="true" className="h-6 w-6 rounded-full border-2 border-brand-light border-t-brand-blue motion-safe:animate-spin" />
        <span className="text-sm">Laden…</span>
      </div>
    </div>
  );
}
