import { addressSchema } from '../../src/features/addresses/address.schema';
import { provinces } from '../../src/shared/canada-postal';

const address = {
  firstName: 'Test', lastName: 'Customer', addressLine1: '1 Test Street', city: 'Test', country: 'ca',
};

it.each([
  ['A1A 1A1', 'NL'], ['B3J 2Y3', 'NS'], ['C1A 4P3', 'PE'], ['E3B 1B5', 'NB'],
  ['G1R 5M1', 'QC'], ['H2X 1Y4', 'QC'], ['J8T 8R1', 'QC'],
  ['K2P 1A1', 'ON'], ['L4B 2N3', 'ON'], ['M5V 3A8', 'ON'], ['N2L 3G1', 'ON'], ['P7B 6E4', 'ON'],
  ['R3C 4T3', 'MB'], ['S7K 0J5', 'SK'], ['T5J 2R7', 'AB'], ['V6B 1A1', 'BC'],
  ['X0A 0H0', 'NU'], ['X0B 0C0', 'NU'], ['X0C 0G0', 'NU'],
  ['X0E 0A0', 'NT'], ['X0G 0A0', 'NT'], ['X1A 2P7', 'NT'],
  ['Y0A 1C0', 'YT'], ['Y0B 1A0', 'YT'], ['Y1A 1C2', 'YT'],
  ['K1A 0B1', 'ON'], ['K1A 0G3', 'QC'], ['K1A 0S5', 'QC'],
])('allows only the matching region for %s (%s)', (postalCode, region) => {
  for (const province of provinces) {
    const result = addressSchema.safeParse({
      ...address, province: province.toLowerCase(), postalCode: postalCode.toLowerCase().replace(' ', ''),
    });
    expect(result.success).toBe(province === region);
    if (result.success) expect(result.data).toMatchObject({ province, country: 'CA', postalCode });
    else expect(result.error.issues[0].path).toEqual(['postalCode']);
  }
});

it.each(['X0D 0A0', 'X2B 1A1', 'Y9Z 2B2', 'K1A 9Z9'])('rejects unsupported codes such as %s', postalCode => {
  for (const province of provinces) {
    expect(addressSchema.safeParse({ ...address, province, postalCode }).success).toBe(false);
  }
});

it('preserves a non-Canadian billing address', () => {
  const billing = { ...address, country: 'FR', city: 'Paris', postalCode: '75001' };
  expect(addressSchema.parse(billing)).toEqual(billing);
});
