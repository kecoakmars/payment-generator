import type { Metadata } from "next";
import {
  DM_Sans,
  IBM_Plex_Mono,
  Inter,
  JetBrains_Mono,
  Newsreader,
  Outfit,
  Plus_Jakarta_Sans,
  Space_Grotesk,
} from "next/font/google";
import { getStoreSettings } from "@/lib/store-settings";
import { ThemeProvider, MODE_STORAGE_KEY } from "@/components/theme-provider";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-plus-jakarta",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

const newsreader = Newsreader({
  subsets: ["latin"],
  variable: "--font-newsreader",
  display: "swap",
});

const dmSans = DM_Sans({
  subsets: ["latin"],
  variable: "--font-dm-sans",
  display: "swap",
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-ibm-plex-mono",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const outfit = Outfit({
  subsets: ["latin"],
  variable: "--font-outfit",
  display: "swap",
});

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-space-grotesk",
  display: "swap",
});

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getStoreSettings();
  return {
    title: {
      default: settings.storeName,
      template: `%s — ${settings.storeName}`,
    },
    description:
      settings.storeTagline ||
      "Halaman pembayaran resmi untuk menyelesaikan pesanan Anda dengan aman dan cepat.",
    robots: {
      index: false,
      follow: false,
      nocache: true,
      googleBot: {
        index: false,
        follow: false,
        noimageindex: true,
        "max-snippet": 0,
      },
    },
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const settings = await getStoreSettings();
  const defaultMode = settings.themeMode === "DARK" ? "dark" : "light";

  const fontClasses = [
    plusJakarta.variable,
    jetbrainsMono.variable,
    newsreader.variable,
    dmSans.variable,
    ibmPlexMono.variable,
    inter.variable,
    outfit.variable,
    spaceGrotesk.variable,
  ].join(" ");

  const antiFlickerScript = `(function(){try{var m=localStorage.getItem(${JSON.stringify(
    MODE_STORAGE_KEY
  )});if(m==="light"||m==="dark"){document.documentElement.dataset.mode=m;}}catch(e){}})();`;

  return (
    <html
      lang="id"
      data-theme={settings.themeId}
      data-mode={defaultMode}
      className={fontClasses}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: antiFlickerScript }} />
      </head>
      <body>
        <ThemeProvider
          initialThemeId={settings.themeId}
          initialDefaultMode={settings.themeMode}
        >
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
