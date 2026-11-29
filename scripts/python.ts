/** Resolves the Python executable for content validation and build scripts. */
export function resolvePythonCommand(): string {
  const configured = process.env.IEOS_PYTHON?.trim();
  return configured || 'python';
}
