import { ForgotPasswordView } from "@/components/modules/auth/auth-views";
import { localizedMetadata } from "@/i18n/metadata";

export function generateMetadata() {
  return localizedMetadata("forgotPassword");
}

export default function Page() {
  return <ForgotPasswordView />;
}
