/** "981-8571406" and "+977 9818571406" both become "9818571406". */
export function normalizePhone(phone: string) {
  const digits = phone.replace(/\D/g, "");
  return digits.length === 13 && digits.startsWith("977")
    ? digits.slice(3)
    : digits;
}

// Numbers are assumed to be Nepali (+977), since wa.me needs a country code.
function international(phone: string) {
  return `977${normalizePhone(phone)}`;
}

export function telHref(phone: string) {
  return `tel:+${international(phone)}`;
}

export function whatsappHref(phone: string) {
  return `https://wa.me/${international(phone)}`;
}
