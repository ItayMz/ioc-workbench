import { test, expect } from '@playwright/test'

// A small, meaningful smoke suite over the single most important user journey: paste IOCs,
// analyze them, switch workflows, and clear. Deliberately NOT exhaustive - see README for the
// full test pyramid (unit tests cover business logic in depth; this only proves the app is
// wired together correctly end-to-end in a real browser).
//
// Selectors intentionally use accessible roles/labels/text (getByRole/getByLabel/getByText),
// never CSS class names or pixel positions, so this suite survives styling/markup refactors
// that don't change what the analyst actually sees and interacts with.

const SAMPLE_IOCS = [
  '8.8.8.8',
  'evil-example.com',
  'https://evil-example.com/path',
  'd94873ad85946c78543fce6eb38cee78',
].join('\n')

test('paste, analyze, switch workflows, and clear - the core analyst workflow', async ({ page }) => {
  const consoleErrors = []
  const pageErrors = []
  const failedRequests = []

  page.on('console', (message) => {
    if (message.type() === 'error') {
      consoleErrors.push(message.text())
    }
  })
  page.on('pageerror', (error) => {
    pageErrors.push(String(error))
  })
  page.on('requestfailed', (request) => {
    failedRequests.push(`${request.url()} - ${request.failure()?.errorText}`)
  })

  await test.step('1. Application loads successfully', async () => {
    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'IOC Workbench' })).toBeVisible()
  })

  const analyzeButton = page.getByRole('button', { name: 'Analyze IOCs' })

  await test.step('2. Backend connectivity is reflected correctly', async () => {
    // The Analyze action is disabled until the app confirms a live backend connection - this
    // is a stable functional signal of connectivity, unlike the status banner text, which is
    // designed to hide itself once connected.
    await expect(analyzeButton).toBeEnabled({ timeout: 15_000 })
  })

  await test.step('3. Paste a small set of valid indicators', async () => {
    await page.getByPlaceholder('Paste IOC text here').fill(SAMPLE_IOCS)
  })

  await test.step('4. Analyze them', async () => {
    await analyzeButton.click()
  })

  await test.step('5. Detected Indicators renders the expected IOC values', async () => {
    await expect(page.getByRole('heading', { name: 'Detected Indicators' })).toBeVisible()

    // Each IOC type is grouped under a collapsed, expandable section (e.g. "IPv4 1") - expand
    // the ones we're about to check.
    await page.getByRole('button', { name: 'IPv4 1', exact: true }).click()
    await page.getByRole('button', { name: 'Domains 1', exact: true }).click()
    await page.getByRole('button', { name: 'MD5 1', exact: true }).click()

    // Detected Indicators shows values defanged by default (e.g. "8.8.8.8" -> "8[.]8[.]8[.]8" -
    // see src/services/defang.js) - assert on what an analyst actually sees by default.
    await expect(page.getByText('8[.]8[.]8[.]8', { exact: true })).toBeVisible()
    await expect(page.getByText('evil-example[.]com', { exact: true })).toBeVisible()
    await expect(page.getByText('d94873ad85946c78543fce6eb38cee78', { exact: true })).toBeVisible()
  })

  await test.step('6. Switching workflows updates the UI correctly', async () => {
    // Defender-only control.
    await expect(page.getByLabel('Campaign name')).toBeVisible()

    await page.getByRole('button', { name: /CrowdStrike/ }).click()

    // CrowdStrike-only control replaces the Defender-only one.
    await expect(page.getByLabel('Severity')).toBeVisible()
    await expect(page.getByLabel('Campaign name')).toBeHidden()

    // Detected Indicators from step 5 are still present - switching workflows must not lose
    // the existing analysis.
    await expect(page.getByRole('heading', { name: 'Detected Indicators' })).toBeVisible()

    await page.getByRole('button', { name: /Microsoft Defender/ }).click()
    await expect(page.getByLabel('Campaign name')).toBeVisible()
  })

  await test.step('7. The Best Practice expiration helper appears where expected', async () => {
    // Best Practice is the default Expiration mode, so its helper text should already be
    // visible on the (now re-selected) Defender Expiration control without any extra action.
    await expect(page.getByText('Automatically applies the recommended expiration based on IOC type.')).toBeVisible()
  })

  await test.step('8. Clear resets the analysis and input', async () => {
    await page.getByRole('button', { name: 'Clear' }).click()

    await expect(page.getByPlaceholder('Paste IOC text here')).toHaveValue('')
    await expect(page.getByRole('heading', { name: 'Detected Indicators' })).toBeHidden()
  })

  await test.step('No uncaught errors or failed requests occurred during the journey', async () => {
    expect(pageErrors, `Uncaught page errors: ${pageErrors.join('; ')}`).toEqual([])
    expect(failedRequests, `Failed network requests: ${failedRequests.join('; ')}`).toEqual([])
    expect(consoleErrors, `Console errors: ${consoleErrors.join('; ')}`).toEqual([])
  })
})
