const DISPOSABLE_DOMAINS = new Set([
  "10minutemail.com",
  "guerrillamail.com",
  "guerrillamail.de",
  "guerrillamail.net",
  "guerrillamail.org",
  "mailinator.com",
  "tempmail.com",
  "throwaway.email",
  "yopmail.com",
  "yopmail.fr",
  "sharklasers.com",
  "guerrillamailblock.com",
  "grr.la",
  "dispostable.com",
  "trashmail.com",
  "trashmail.me",
  "trashmail.net",
  "mailnesia.com",
  "maildrop.cc",
  "tempr.email",
  "harakirimail.com",
  "discard.email",
  "mailsac.com",
  "fakeinbox.com",
  "tempail.com",
  "temp-mail.org",
  "temp-mail.io",
  "emailondeck.com",
  "getnada.com",
  "mohmal.com",
  "minutemail.com",
  "mytemp.email",
  "getairmail.com",
  "mailtemp.info",
  "tempinbox.com",
]);

export function isDisposableEmail(email: string): boolean {
  const domain = email.split("@")[1]?.toLowerCase();
  if (!domain) return false;
  return DISPOSABLE_DOMAINS.has(domain);
}
