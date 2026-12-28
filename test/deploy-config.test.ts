// The deploy configuration is this system's, not the template's (ADR-0002, ADR-0008). Given-When-Then.

import { describe, expect, it } from "vitest";
import wranglerText from "../wrangler.jsonc?raw";

/** The configuration without its comment lines (it has no trailing commas). */
const config = JSON.parse(wranglerText.replace(/^\s*\/\/.*$/gm, ""));

describe("Deploy configuration (wrangler.jsonc)", () => {
  it("ADR-0002 the Worker, its address and its database are guita's, never ping's", () => {
    // Given the configuration that a merge to main deploys
    // When its names are read
    // Then they are this system's, so a deploy cannot touch ping
    expect(config.name).toBe("guita");
    expect(config.routes).toEqual([{ pattern: "guita.joakososa.dev", custom_domain: true }]);
    expect(config.d1_databases.map((d: { database_name: string }) => d.database_name)).toEqual(["guita"]);
    expect(config.d1_databases[0].database_id).toMatch(/^(?!0{8})[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/); // no placeholder
    expect(wranglerText).not.toContain("9a0fefef-30ef-4750-8af5-26747ee70772"); // ping's database
  });

  it("ADR-0008 workers.dev and preview URLs, which would bypass Access, are off", () => {
    // Given the same configuration
    // When its public addresses are read
    // Then only the custom domain is on
    expect(config.workers_dev).toBe(false);
    expect(config.preview_urls).toBe(false);
  });
});
