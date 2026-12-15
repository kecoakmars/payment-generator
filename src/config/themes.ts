import type { ThemeId, ThemeMode } from "@/db/schema";

export interface ThemeDefinition {
  id: ThemeId;
  name: string;
  subtitle: string;
  description: string;
  swatches: {
    light: { bg: string; surface: string; accent: string; text: string };
    dark: { bg: string; surface: string; accent: string; text: string };
  };
}

export const THEME_IDS: readonly ThemeId[] = [
  "swiss",
  "editorial",
  "nordic",
  "matcha",
  "mono",
] as const;

export const THEME_MODES: readonly ThemeMode[] = ["LIGHT", "DARK"] as const;

export const THEMES: Record<ThemeId, ThemeDefinition> = {
  swiss: {
    id: "swiss",
    name: "Swiss Ledger",
    subtitle: "Presisi & Minimalis",
    description:
      "Gaya fintech presisi dengan permukaan alabaster bersih, tipografi geometris tajam, dan aksen emerald.",
    swatches: {
      light: {
        bg: "#F6F7F5",
        surface: "#FFFFFF",
        accent: "#0E7A5F",
        text: "#111615",
      },
      dark: {
        bg: "#0F1211",
        surface: "#161B19",
        accent: "#2BB58E",
        text: "#EDF2F0",
      },
    },
  },
  editorial: {
    id: "editorial",
    name: "Atelier Editorial",
    subtitle: "Hangat & Butik",
    description:
      "Kanvas kertas gading hangat berpadu judul serif editorial dan aksen terracotta yang tenang.",
    swatches: {
      light: {
        bg: "#F6F1E9",
        surface: "#FFFDF9",
        accent: "#B4532A",
        text: "#1F1B18",
      },
      dark: {
        bg: "#171412",
        surface: "#211C19",
        accent: "#DF8454",
        text: "#F3ECE3",
      },
    },
  },
  nordic: {
    id: "nordic",
    name: "Nordic Slate",
    subtitle: "Perbankan & Korporat",
    description:
      "Nuansa payment gateway profesional dengan slate sejuk dan aksen biru perbankan yang terpercaya.",
    swatches: {
      light: {
        bg: "#F2F5F9",
        surface: "#FFFFFF",
        accent: "#1B56B8",
        text: "#0E1726",
      },
      dark: {
        bg: "#0B1220",
        surface: "#121C2F",
        accent: "#5A9BFF",
        text: "#E9F0FA",
      },
    },
  },
  matcha: {
    id: "matcha",
    name: "Studio Organic",
    subtitle: "Ramah & Kreator",
    description:
      "Permukaan sage lembut dengan sudut membulat natural dan aksen pinus yang nyaman dibaca.",
    swatches: {
      light: {
        bg: "#F2F5F0",
        surface: "#FCFDFB",
        accent: "#3A6B4C",
        text: "#18231B",
      },
      dark: {
        bg: "#101712",
        surface: "#18221B",
        accent: "#72B086",
        text: "#EBF2EC",
      },
    },
  },
  mono: {
    id: "mono",
    name: "Mono Print",
    subtitle: "Tegas & Editorial Print",
    description:
      "Kontras tinggi dengan garis batas solid 2px, bayangan offset tegas, dan aksen signal vermilion.",
    swatches: {
      light: {
        bg: "#F4F3EE",
        surface: "#FFFFFF",
        accent: "#C83E1D",
        text: "#121212",
      },
      dark: {
        bg: "#111110",
        surface: "#1A1A18",
        accent: "#F06443",
        text: "#F5F4EF",
      },
    },
  },
};

export const THEME_LIST: ThemeDefinition[] = THEME_IDS.map((id) => THEMES[id]);

export function isValidThemeId(value: string): value is ThemeId {
  return (THEME_IDS as readonly string[]).includes(value);
}

export function isValidThemeMode(value: string): value is ThemeMode {
  return (THEME_MODES as readonly string[]).includes(value);
}

export interface PublicStoreSettings {
  storeName: string;
  storeTagline: string | null;
  supportContact: string | null;
  themeId: ThemeId;
  themeMode: ThemeMode;
}

export const DEFAULT_STORE_SETTINGS: PublicStoreSettings = {
  storeName: "PayLink Studio",
  storeTagline: "Pembayaran instan & pengiriman produk digital terverifikasi.",
  supportContact: null,
  themeId: "swiss",
  themeMode: "LIGHT",
};
