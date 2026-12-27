import { useTranslation } from 'react-i18next';
import { canadianPostalIssue, postalPattern, provinces } from '../../../../server/src/shared/canada-postal';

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
  const issue = canadian ? canadianPostalIssue(address.postalCode, address.province) : undefined;
  const message = issue === 'mismatch' ? t('common.postalMismatch')
    : issue === 'unknown' ? t('common.postalUnknown') : '';
  const errorId = postalId + '-error';
  return (
    <>
      <div>
        <label htmlFor={postalId} className={label}>{t('common.postalCode')}</label>
        <input id={postalId} required value={address.postalCode} maxLength={20}
          autoComplete={scope + 'postal-code'} className={inputClass}
          ref={field => { field?.setCustomValidity(message); }}
          aria-invalid={message ? true : undefined}
          aria-describedby={message ? errorId : undefined}
          pattern={canadian ? postalPattern : '.*\\S.*'}
          title={canadian ? t('common.postalHint') : undefined}
          placeholder={canadian ? 'H2X 1Y4' : undefined}
          onChange={event => onChange('postalCode', canadian ? event.target.value.trimStart().toUpperCase() : event.target.value)}
          onBlur={() => onChange('postalCode', address.postalCode.trim())}
        />
        {message && <p id={errorId} role="alert" className="mt-2 text-sm text-red-700">{message}</p>}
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
