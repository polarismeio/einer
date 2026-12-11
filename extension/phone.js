const library = () => globalThis.libphonenumber;
export function phoneParts(profile = {}) {
  const raw = (profile.phone || '').trim();
  let country = profile.phoneCountry || '', code = profile.phoneCountryCode || '', number = raw;
  if (country && !library()?.isSupportedCountry(country)) country = '';
  if (raw && library()) {
    const parsed = library().parsePhoneNumberFromString(raw, {defaultCountry:country || undefined, extract:false});
    if (parsed && !parsed.ext && (raw.startsWith('+') || country)) {
      number = parsed.nationalNumber; code = '+' + parsed.countryCallingCode;
      country = parsed.country || (country && library().getCountryCallingCode(country) === parsed.countryCallingCode ? country : '');
    }
  }
  if (country && library()?.isSupportedCountry(country)) code = '+' + library().getCountryCallingCode(country);
  return {phone: number, phoneCountry:country, phoneCountryCode:code};
}
export function phoneCountries() {
  const names = new Intl.DisplayNames(['en'],{type:'region'});
  return library().getCountries().map(country=>({country,code:'+'+library().getCountryCallingCode(country),name:names.of(country)})).sort((a,b)=>a.name.localeCompare(b.name));
}
export function displayPhone(profile) { const p=phoneParts(profile);return [p.phoneCountryCode,p.phone].filter(Boolean).join(' '); }
