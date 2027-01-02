import { observer } from "mobx-react-lite";
import { useEditor } from "../store/context";
import { DraftsDialog } from "./DraftsDialog";
import { LongTermDialog } from "./LongTerm";
import { PatientDrawer } from "./PatientDrawer";
import { PatientInfoDialog } from "./PatientInfoDialog";
import { PrintPreviewDialog } from "./PrintPreviewDialog";
import { SmsDialog } from "./SmsDialog";
import { GroupBuilder } from "../components/groups/GroupBuilder";

/** Renders the open visit dialog, if any. */
export const VisitDialogs = observer(function VisitDialogs() {
  const { visit } = useEditor();
  switch (visit.dialog) {
    case "patient":
    case "patientNew":
      return <PatientDrawer />;
    case "preview":
    case "printOptions":
      return <PrintPreviewDialog />;
    case "drafts":
      return <DraftsDialog />;
    case "patientInfo":
      return <PatientInfoDialog key={visit.patient?.id} />;
    case "longTerm":
      return <LongTermDialog key={visit.patient?.id} />;
    case "sms":
      return <SmsDialog />;
    case "builder":
      return visit.builder ? <GroupBuilder key={visit.builder.id ?? "new"} init={visit.builder} /> : null;
    default:
      return null;
  }
});
