import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const appPath = resolve(process.cwd(), "client/src/App.tsx");
const adminLayoutPath = resolve(process.cwd(), "client/src/components/AdminLayout.tsx");

describe("Invoercentrum clientroute", () => {
  it("registreert de adminroute binnen de Switch vóór de catch-all 404-route", () => {
    const appSource = readFileSync(appPath, "utf8");
    const importIndex = appSource.indexOf('import Invoercentrum from "./pages/admin/Invoercentrum";');
    const switchStart = appSource.indexOf("<Switch>");
    const routeIndex = appSource.indexOf('<Route path="/admin/invoercentrum" component={Invoercentrum} />');
    const fallbackIndex = appSource.indexOf("<Route component={NotFound} />");

    expect(importIndex).toBeGreaterThanOrEqual(0);
    expect(routeIndex).toBeGreaterThan(switchStart);
    expect(routeIndex).toBeLessThan(fallbackIndex);
  });

  it("toont de route in de gedeelde beheer-navigatie voor desktop en mobiele drawer", () => {
    const layoutSource = readFileSync(adminLayoutPath, "utf8");

    expect(layoutSource).toContain('{ href: "/admin/invoercentrum", label: "Invoercentrum", icon: FileInput }');
    expect(layoutSource).toContain("<SidebarContent />");
    expect(layoutSource).toContain("Mobile sidebar drawer");
  });
});
