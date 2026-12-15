/**
 * Layer B (Edge Anti-Scraping & Scanner Blocking):
 * Pure Edge-compatible guards that block automated vulnerability scanners,
 * probe paths, headless scrapers, and AI/SEO crawlers before touching DB,
 * while preserving full compatibility with real mobile/desktop browsers and
 * WhatsApp/Telegram/Instagram WebViews.
 */

const BLOCKED_PROBE_PREFIXES = [
  "/.env",
  "/.git",
  "/.svn",
  "/.hg",
  "/.aws",
  "/.vscode",
  "/.idea",
  "/.htaccess",
  "/.htpasswd",
  "/.ds_store",
  "/wp-admin",
  "/wp-login",
  "/wp-content",
  "/wp-includes",
  "/xmlrpc.php",
  "/phpmyadmin",
  "/pma",
  "/adminer",
  "/cgi-bin",
  "/actuator",
  "/server-status",
  "/server-info",
  "/phpinfo",
  "/vendor/phpunit",
  "/telescope",
];

const BLOCKED_PROBE_EXTENSIONS = [
  ".php",
  ".asp",
  ".aspx",
  ".jsp",
  ".cgi",
  ".sql",
  ".bak",
  ".old",
  ".orig",
  ".swp",
  ".env",
  ".ini",
  ".log",
  ".yml",
  ".yaml",
  ".toml",
  ".sh",
];

const BLOCKED_BOT_PATTERNS: readonly RegExp[] = [
  // CLI HTTP clients & scripting scrapers
  /\b(curl|wget|httpie|aria2|lynx|libwww-perl|lwp-trivial)\b/i,
  /\b(python-requests|python-urllib|aiohttp|httpx|scrapy|mechanize|beautifulsoup)\b/i,
  /\b(go-http-client|java\/|okhttp|apache-httpclient|ruby|php\/|guzzlehttp)\b/i,
  /\b(node-fetch|undici|axios\/|got\/|superagent|postmanruntime|insomnia)\b/i,
  // Headless browsers & automation frameworks
  /\b(headlesschrome|phantomjs|playwright|puppeteer|selenium|webdriver|cypress)\b/i,
  // Site cloners & archivers
  /\b(httrack|webcopier|sitesucker|teleport|offline explorer|ia_archiver|archive\.org_bot|wayback)\b/i,
  // Vulnerability scanners & offensive recon tools
  /\b(sqlmap|nikto|nmap|masscan|zgrab|nuclei|dirbuster|gobuster|ffuf|wpscan|acunetix|nessus|openvas|burp|metasploit|hydra|feroxbuster)\b/i,
  // Search, SEO, and AI training crawlers
  /\b(googlebot|bingbot|yandexbot|baiduspider|duckduckbot|slurp|sogou|exabot|petalbot)\b/i,
  /\b(ahrefsbot|semrushbot|mj12bot|dotbot|blexbot|dataforseobot|screaming frog|megaindex|rogerbot)\b/i,
  /\b(gptbot|chatgpt-user|ccbot|claudebot|anthropic-ai|bytespider|perplexitybot|amazonbot|applebot-extended|diffbot|omgili|cohere-ai)\b/i,
];

export function isBlockedProbePath(pathname: string): boolean {
  const lower = pathname.toLowerCase();

  // Never block ACME certificate validation paths
  if (lower.startsWith("/.well-known/acme-challenge/")) {
    return false;
  }

  for (const prefix of BLOCKED_PROBE_PREFIXES) {
    if (lower === prefix || lower.startsWith(`${prefix}/`) || lower.startsWith(`${prefix}.`)) {
      return true;
    }
  }

  for (const ext of BLOCKED_PROBE_EXTENSIONS) {
    if (lower.endsWith(ext)) {
      return true;
    }
  }

  // Block path traversal attempts in URL path
  if (lower.includes("..") || lower.includes("%2e%2e")) {
    return true;
  }

  return false;
}

export function isBlockedBotUserAgent(userAgent: string | null | undefined): boolean {
  const ua = (userAgent || "").trim();

  // Real desktop/mobile browsers and WebViews always send a User-Agent
  if (!ua || ua.length < 8) {
    return true;
  }

  for (const pattern of BLOCKED_BOT_PATTERNS) {
    if (pattern.test(ua)) {
      return true;
    }
  }

  return false;
}
