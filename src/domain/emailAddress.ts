const UWO_EMAIL = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@uwo\.ca$/i;

export function normalizeUwoEmail(input: string): string | null {
  const email = input.trim().toLowerCase();
  if (!UWO_EMAIL.test(email)) return null;
  const [local] = email.split("@");
  if (!local) return null;
  return email;
}

export function isUwoEmail(input: string): boolean {
  return normalizeUwoEmail(input) !== null;
}
