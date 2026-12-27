// Shared by the browser and the API. Keep this module free of server imports.
export const provinces = ['AB', 'BC', 'MB', 'NB', 'NL', 'NS', 'NT', 'NU', 'ON', 'PE', 'QC', 'SK', 'YT'] as const;
type Province = typeof provinces[number];
export const postalPattern = '[ABCEGHJ-NPRSTVXY][0-9][ABCEGHJ-NPRSTV-Z] ?[0-9][ABCEGHJ-NPRSTV-Z][0-9]';
const postalFormat = new RegExp('^' + postalPattern + '$');
export const provinceCodes: ReadonlySet<string> = new Set(provinces);

const regions: Readonly<Record<string, Province | undefined>> = {
  A: 'NL', B: 'NS', C: 'PE', E: 'NB', G: 'QC', H: 'QC', J: 'QC',
  K: 'ON', L: 'ON', M: 'ON', N: 'ON', P: 'ON', R: 'MB', S: 'SK', T: 'AB', V: 'BC',
  X0A: 'NU', X0B: 'NU', X0C: 'NU', X0E: 'NT', X0G: 'NT', X1A: 'NT',
  Y0A: 'YT', Y0B: 'YT', Y1A: 'YT',
  // Federal mail for both Ottawa and Gatineau can use K1A. See docs/api.md.
  K1A0B1: 'ON', K1A0G3: 'QC', K1A0S5: 'QC',
};

export function canadianPostalIssue(postalCode: string, province?: string) {
  if (!postalFormat.test(postalCode)) return 'format';
  const compact = postalCode.replace(' ', '');
  let prefix = compact[0];
  if (compact.startsWith('K1A')) prefix = compact;
  else if (prefix === 'X' || prefix === 'Y') prefix = compact.slice(0, 3);
  const region = regions[prefix];
  if (!region) return 'unknown';
  if (provinceCodes.has(province ?? '') && region !== province) return 'mismatch';
}
