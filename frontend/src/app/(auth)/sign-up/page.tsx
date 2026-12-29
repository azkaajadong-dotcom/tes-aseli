import { SignUpView } from "@/components/modules/auth/auth-views";
import { localizedMetadata } from "@/i18n/metadata";

export function generateMetadata() {
  return localizedMetadata("signUp");
}

export default function Page() {
  return <SignUpView />;
}
