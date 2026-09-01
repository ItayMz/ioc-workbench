// Shared RFC4180-style CSV field quoting. Before this module existed, an identical copy of
// this exact function lived independently in defenderCsv.js (as escapeCsvValue) and
// crowdstrikeBlockingExport.js (as csvEscape) - genuinely byte-for-byte the same logic, so
// consolidated here as the one shared implementation both exporters call.
//
// Quotes a field only when it contains a comma, double-quote, or newline, and doubles any
// embedded double-quotes - standard CSV quoting, not a security control on its own (see each
// exporter's own formula-injection guard for that - those remain separate, see README/PR notes:
// they are NOT byte-identical between exporters and were intentionally left unmerged).
export function escapeCsvField(value) {
  const serialized = String(value ?? '')
  if (!/[",\n\r]/.test(serialized)) {
    return serialized
  }

  return `"${serialized.replace(/"/g, '""')}"`
}
