import type { Metadata, Viewport } from "next";
import Shell from "@/components/Shell";
import { StoreProvider } from "@/lib/store";
import "./globals.css";

export const metadata: Metadata = {
  title: "Mon Agenda",
  description: "Tes tâches du quotidien et tes devoirs, placés dans ton temps libre.",
  // Ajout à l'écran d'accueil de l'iPhone : ouverture en plein écran, comme une app.
  appleWebApp: { capable: true, title: "Mon Agenda", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#ffffff",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fr">
      <body>
        <StoreProvider>
          <Shell>{children}</Shell>
        </StoreProvider>
      </body>
    </html>
  );
}
