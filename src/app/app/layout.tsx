import { AppShell } from "@/components/AppShell";
import { CampaignProvider } from "@/components/store";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <CampaignProvider>
      <AppShell>{children}</AppShell>
    </CampaignProvider>
  );
}
