// Deterministic, locale-independent row ordering shared by the Defender and CrowdStrike CSV
// exporters: primary key = exported IOC type, secondary key = exported IOC value.
//
// Comparison uses plain UTF-16 code-unit ordering (JS `<`/`>` on strings) after lowercasing -
// never a locale-collation-based comparison (e.g. the String comparison method whose result can
// vary by machine/OS locale), which would make the exported row order non-deterministic across
// analysts' machines.
function compareCaseInsensitiveOrdinal(left, right) {
  const normalizedLeft = String(left ?? '').toLowerCase()
  const normalizedRight = String(right ?? '').toLowerCase()

  if (normalizedLeft < normalizedRight) {
    return -1
  }

  if (normalizedLeft > normalizedRight) {
    return 1
  }

  return 0
}

// Sorts by type first (so every row of the same type is contiguous), then by value within a type.
// Ties (identical type and value, e.g. exact duplicate rows) return 0 - Array.prototype.sort is
// stable per spec, so tied rows keep their original relative order.
export function compareExportRowsByTypeThenValue(leftType, leftValue, rightType, rightValue) {
  const typeComparison = compareCaseInsensitiveOrdinal(leftType, rightType)
  if (typeComparison !== 0) {
    return typeComparison
  }

  return compareCaseInsensitiveOrdinal(leftValue, rightValue)
}
