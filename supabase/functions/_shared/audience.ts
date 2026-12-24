/**
 * Who may be emailed, from the EMAIL_AUDIENCE secret: "everyone", or a list of
 * addresses separated by commas. Nobody if it's missing, so emails can't go
 * out to all users by accident.
 */
export function parseAudience(value: string | undefined): {
  addresses: string[];
  includes: (address: string) => boolean;
} {
  const names = (value ?? "").split(",").map((name) => name.trim().toLowerCase()).filter(Boolean);
  const isEveryone = names.length === 1 && names[0] === "everyone";
  return {
    addresses: names.filter((name) => name.includes("@")),
    includes: (address) => isEveryone || names.includes(address.toLowerCase()),
  };
}
