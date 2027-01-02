/** True when the query needs a migration that this database does not have yet. */
export function isMissingTable(error: unknown) {
  const { cause, code } = error as { cause?: { code?: string }; code?: string };
  return (code ?? cause?.code) === "42P01";
}
