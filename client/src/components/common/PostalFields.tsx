import { useTranslation } from 'react-i18next';

const provinces = ['AB', 'BC', 'MB', 'NB', 'NL', 'NS', 'NT', 'NU', 'ON', 'PE', 'QC', 'SK', 'YT'];
const postalPattern = '[ABCEGHJ-NPRSTVXY][0-9][ABCEGHJ-NPRSTV-Z] ?[0-9][ABCEGHJ-NPRSTV-Z][0-9]';

type Props = {
  prefix: 'field' | 'shipping' | 'billing';
  address: { country: string; province: string; postalCode: string };
  onChange: (field: 'province' | 'postalCode', value: string) => void;
  inputClass: string;
};

export function PostalFields({ prefix, address, onChange, inputClass }: Props) {
  const { t } = useTranslation();
  const canadian = address.country === 'CA';
  const scope = prefix === 'field' ? '' : prefix + ' ';
  const label = 'block text-xs font-medium tracking-widest text-neutral-500 uppercase';
  const postalId = prefix + '-postalCode';
  const provinceId = prefix + '-province';
  return (
    <>
      <div>
        <label htmlFor={postalId} className={label}>{t('common.postalCode')}</label>
        <input id={postalId} required value={address.postalCode} maxLength={20}
          autoComplete={scope + 'postal-code'} className={inputClass}
          pattern={canadian ? postalPattern : '.*\\S.*'}
          title={canadian ? t('common.postalHint') : undefined}
          placeholder={canadian ? 'H2X 1Y4' : undefined}
          onChange={event => onChange('postalCode', canadian ? event.target.value.trimStart().toUpperCase() : event.target.value)}
          onBlur={() => onChange('postalCode', address.postalCode.trim())}
        />
      </div>
      <div>
        <label htmlFor={provinceId} className={label}>{t('common.provinceState')}</label>
        <input id={provinceId} required={canadian} value={address.province}
          autoComplete={scope + 'address-level1'} className={inputClass}
          pattern={canadian ? provinces.join('|') : undefined}
          list={canadian ? provinceId + '-options' : undefined}
          title={canadian ? t('common.provinceHint') : undefined}
          placeholder={canadian ? 'QC' : undefined}
          onChange={event => onChange('province', canadian ? event.target.value.trim().toUpperCase() : event.target.value)}
        />
        {canadian && <datalist id={provinceId + '-options'}>
          {provinces.map(code => <option key={code} value={code} />)}
        </datalist>}
      </div>
    </>
  );
}
