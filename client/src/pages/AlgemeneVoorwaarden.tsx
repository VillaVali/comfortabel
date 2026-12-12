import { FileText } from "lucide-react";
import { LegalDraftPage } from "../components/LegalDraftPage";

export default function AlgemeneVoorwaarden() {
  return (
    <LegalDraftPage
      documentKey="platform_terms"
      Icon={FileText}
      otherRoute="/privacy"
      otherLabel="Bekijk de privacyverklaring"
    />
  );
}
