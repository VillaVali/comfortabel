import { Shield } from "lucide-react";
import { LegalDraftPage } from "../components/LegalDraftPage";

export default function Privacy() {
  return (
    <LegalDraftPage
      documentKey="privacy"
      Icon={Shield}
      otherRoute="/algemene-voorwaarden"
      otherLabel="Bekijk de algemene voorwaarden"
    />
  );
}
