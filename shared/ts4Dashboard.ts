export type Ts4PropertyRoutes = {
  ahead: string;
  mati: string;
  passport: string;
  arrange: string;
  needsPropertySelection: boolean;
};

/**
 * TS4 must never silently choose a property when a resident owns more than one.
 * The existing property page owns the real maintenance and Mati flows.
 */
export function getTs4PropertyRoutes(propertyId?: number): Ts4PropertyRoutes {
  const needsPropertySelection = !propertyId;

  return {
    ahead: propertyId ? `/mijn/woning/${propertyId}?tab=onderhoud` : "#mijn-woningen",
    mati: propertyId ? `/mijn/woning/${propertyId}/huismeester` : "#mijn-woningen",
    passport: propertyId ? `/mijn/woning/${propertyId}` : "#mijn-woningen",
    // This is intentionally a transparent PoC hand-off, not an automated booking flow.
    arrange: "mailto:info@mijncomfortabel.nl?subject=Vervolgstap%20voor%20mijn%20woning",
    needsPropertySelection,
  };
}
