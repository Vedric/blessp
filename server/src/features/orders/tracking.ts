export function trackingLink(carrier?: string | null, number?: string | null, locale = 'en'): string | null {
  if (!number || !/^[a-zA-Z0-9-]{4,64}$/.test(number)) return null;
  switch (carrier?.toLowerCase().replace(/[ ._-]/g, '')) {
    case 'postescanada':
    case 'canadapost':
      return 'https://www.canadapost-postescanada.ca/track-reperage/' + (locale === 'fr' ? 'fr' : 'en') + '#/details/' + number;
    case 'ups': return 'https://www.ups.com/track?tracknum=' + number;
    case 'fedex': return 'https://www.fedex.com/fedextrack/?trknbr=' + number;
    default: return null;
  }
}
