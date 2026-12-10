import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Guards the headers in netlify.toml. The valuable check is the last one: if someone adds a
// CDN script, an embed or an analytics tag to index.html without widening the policy, the
// browser would silently block it in production. Here it fails in CI instead.

const toml = readFileSync(new URL("../netlify.toml", import.meta.url), "utf8");
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

/** Pulls a header value out of the `/*` block, joining TOML's backslash line continuations. */
function header(name: string): string {
  const block = toml.split('for = "/*"')[1] ?? "";
  const match = block.match(new RegExp(`${name} = (?:"""([\\s\\S]*?)"""|"([^"]*)")`));
  if (!match) throw new Error(`${name} is not set for /*`);
  return (match[1] ?? match[2]).replace(/\\\s*\n\s*/g, "").trim();
}

const csp = header("Content-Security-Policy");

const directive = (name: string): string[] => {
  const found = csp
    .split(";")
    .map((d) => d.trim())
    .find((d) => d === name || d.startsWith(`${name} `));
  return found ? found.split(/\s+/).slice(1) : [];
};

describe("Content-Security-Policy", () => {
  it("locks down the directives that matter", () => {
    expect(directive("default-src")).toEqual(["'self'"]);
    expect(directive("script-src")).toEqual(["'self'"]);
    expect(directive("object-src")).toEqual(["'none'"]);
    expect(directive("frame-ancestors")).toEqual(["'none'"]);
    expect(directive("base-uri")).toEqual(["'self'"]);
    expect(directive("form-action")).toEqual(["'self'"]);
  });

  it("allows no inline or eval'd code anywhere", () => {
    expect(csp).not.toContain("unsafe-inline");
    expect(csp).not.toContain("unsafe-eval");
  });

  it("lets the app call its own API", () => {
    expect(directive("connect-src")).toContain("'self'");
  });

  it("covers every cross-origin resource index.html loads", () => {
    const origins = [...html.matchAll(/https:\/\/[a-z0-9.-]+/gi)].map((m) => m[0]);
    expect(origins.length).toBeGreaterThan(0);
    for (const origin of new Set(origins)) {
      expect(csp, `${origin} is loaded by index.html but not allowed by the CSP`).toContain(origin);
    }
  });
});

describe("other security headers", () => {
  it("allows geolocation only to the app itself", () => {
    const permissions = header("Permissions-Policy");
    expect(permissions).toContain("geolocation=(self)");
    expect(permissions).toContain("camera=()");
    expect(permissions).toContain("microphone=()");
  });

  it("sets the rest of the baseline", () => {
    expect(header("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(header("X-Content-Type-Options")).toBe("nosniff");
    expect(header("X-Frame-Options")).toBe("DENY");
    expect(header("Strict-Transport-Security")).toContain("max-age=");
  });
});
