import { BoardView } from "@/components/modules/references/board-view";
import { localizedMetadata } from "@/i18n/metadata";

export function generateMetadata() {
  return localizedMetadata("app.referenceBoard");
}

export default function Page() {
  return <BoardView />;
}
