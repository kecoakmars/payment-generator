import type { MetadataRoute } from "next";

/**
 * Layer A (Anti-Crawling): Explicitly disallow all search engines, web archives,
 * SEO scrapers, and AI training crawlers across the entire origin.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: [
          "*",
          "Googlebot",
          "Bingbot",
          "GPTBot",
          "ChatGPT-User",
          "CCBot",
          "ClaudeBot",
          "anthropic-ai",
          "Google-Extended",
          "Bytespider",
          "PerplexityBot",
          "ia_archiver",
          "AhrefsBot",
          "SemrushBot",
          "MJ12bot",
        ],
        disallow: "/",
      },
    ],
  };
}
