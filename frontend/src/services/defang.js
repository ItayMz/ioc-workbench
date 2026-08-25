// Assumes input is already normalized/fanged (e.g. ParsedIOC.refanged_value), not raw user input.
// Applying this to an already-defanged string would double-bracket it.
export function defangValue(value) {
  return String(value || '')
    .replace(/https:\/\//gi, 'hxxps://')
    .replace(/http:\/\//gi, 'hxxp://')
    .replace(/@/g, '[at]')
    .replace(/\./g, '[.]')
}
