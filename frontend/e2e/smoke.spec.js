import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'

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

  await test.step('7. The Best Practice expiration info tooltip appears where expected', async () => {
    // Best Practice is the default Expiration mode, so its info tooltip trigger should already be
    // visible on the (now re-selected) Defender Expiration control without any extra action.
    await expect(page.getByRole('button', { name: 'Best Practice expiration details' })).toBeVisible()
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

// Regression test for a bug where a Default Category change made AFTER Analyze was silently
// ignored by the Defender CSV export - the export kept using whatever category was selected at
// analysis time. See useExpirationPolicy-style App.jsx wiring: the fix reads the live
// `defaultCategory` state at export time instead of a frozen analysis-time payload snapshot.
test('changing Default Category after analysis is reflected in the exported Defender CSV', async ({ page }) => {
  await page.goto('/')
  const analyzeButton = page.getByRole('button', { name: 'Analyze IOCs' })
  await expect(analyzeButton).toBeEnabled({ timeout: 15_000 })

  await page.getByPlaceholder('Paste IOC text here').fill('evil-example.com')
  await analyzeButton.click()
  await expect(page.getByRole('heading', { name: 'Detected Indicators' })).toBeVisible()

  // Default Category defaults to Malware - change it to a different value AFTER the analysis
  // already ran, which is exactly the sequence the bug required to reproduce.
  const categorySelect = page.getByRole('combobox', { name: 'Default Category' })
  await expect(categorySelect).toHaveText('Malware')
  await categorySelect.click()
  await page.getByRole('option', { name: 'Ransomware' }).click()
  await expect(categorySelect).toHaveText('Ransomware')

  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Defender CSV' }).first().click()
  const download = await downloadPromise

  const downloadPath = await download.path()
  const csvContent = readFileSync(downloadPath, 'utf8')
  const [, dataLine] = csvContent.split(/\r\n|\n/)
  const columns = dataLine.split(',')

  // Category is column index 9 (IndicatorType, IndicatorValue, ExpirationTime, Action, Severity,
  // Title, Description, RecommendedActions, RbacGroups, Category, ...).
  expect(columns[9]).toBe('Ransomware')
  expect(csvContent).not.toContain(',Malware,')
})

// Regression test for the adjacent Campaign Name bug: manually-pasted/text indicators have no
// file-provided campaign name, so they must always use whatever Campaign Name is currently
// selected in the UI at export time - not a value frozen at analysis time.
test('changing Campaign Name after analysis is reflected in the exported Defender CSV for manually-entered indicators', async ({ page }) => {
  await page.goto('/')
  const analyzeButton = page.getByRole('button', { name: 'Analyze IOCs' })
  await expect(analyzeButton).toBeEnabled({ timeout: 15_000 })

  const campaignNameInput = page.getByLabel('Campaign name')
  await campaignNameInput.fill('Campaign-A')

  await page.getByPlaceholder('Paste IOC text here').fill('manual-example.com')
  await analyzeButton.click()
  await expect(page.getByRole('heading', { name: 'Detected Indicators' })).toBeVisible()

  // Change Campaign Name AFTER analysis already ran.
  await campaignNameInput.fill('Campaign-B')

  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Defender CSV' }).first().click()
  const download = await downloadPromise

  const csvContent = readFileSync(await download.path(), 'utf8')
  const [, dataLine] = csvContent.split(/\r\n|\n/)
  const columns = dataLine.split(',')

  // Title is column index 5, Description is column index 6.
  expect(columns[5]).toBe('Campaign-B IOC')
  expect(columns[6]).toBe('Indicators associated with Campaign-B.')
  expect(csvContent).not.toContain('Campaign-A')
})

// Regression test for the same bug's file-metadata side: a row-level Campaign Name that came
// from the uploaded file's own event_info column is authoritative and must survive a later
// change to the global Campaign Name field in the UI.
test('a file-provided Campaign Name is preserved in the exported Defender CSV even after the UI Campaign Name is changed', async ({ page }) => {
  await page.goto('/')
  const analyzeButton = page.getByRole('button', { name: 'Analyze IOCs' })
  await expect(analyzeButton).toBeEnabled({ timeout: 15_000 })

  const csvUpload = 'type,value,event_info\ndomain,file-example.com,Campaign-A\n'
  await page.locator('input[type="file"]').setInputFiles({
    name: 'campaign-a.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(csvUpload, 'utf8'),
  })
  await expect(page.getByText('campaign-a.csv')).toBeVisible()

  // Change the global Campaign Name in the UI BEFORE analysis - the file's own event_info value
  // must still win for this row once exported.
  await page.getByLabel('Campaign name').fill('Campaign-B')

  await analyzeButton.click()
  await expect(page.getByRole('heading', { name: 'Detected Indicators' })).toBeVisible()

  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Defender CSV' }).first().click()
  const download = await downloadPromise

  const csvContent = readFileSync(await download.path(), 'utf8')
  const [, dataLine] = csvContent.split(/\r\n|\n/)
  const columns = dataLine.split(',')

  expect(columns[1]).toBe('file-example.com')
  expect(columns[5]).toBe('Campaign-A IOC')
  expect(columns[6]).toBe('Indicators associated with Campaign-A.')
  expect(csvContent).not.toContain('Campaign-B')
})

// End-to-end coverage for the CrowdStrike duplicate-cleanup retry workflow: export a normal
// CrowdStrike CSV, then paste a mix of (1) a full explicit "Duplicate type/value" Warning line
// and (2) a bare indicator value with NO Warning/Details text at all (the real-world case where
// the analyst could only select the Indicator Value column, or the final entry's Warning line
// was cut off from the selection) - both must still be recognized and removed, while a value
// never part of the export must be reported as unmatched and never removed.
test('CrowdStrike duplicate cleanup: retry export removes any snapshot value found in the pasted text, even without an explicit Duplicate message', async ({ page }) => {
  const MD5_VALUE = 'a'.repeat(32)
  const SHA256_VALUE = 'b'.repeat(64)
  const UNRELATED_SHA256_VALUE = 'c'.repeat(64)
  // A generic public IP outside any Infrastructure Guard-recognized CDN/DNS provider range (not
  // 8.8.8.8/similar, which Infrastructure Guard flags as shared infrastructure and excludes from
  // the blocking export by default) and outside any reserved/documentation range (which the
  // backend parser would reject as invalid).
  const IPV4_VALUE = '41.203.18.5'

  await page.goto('/')
  const analyzeButton = page.getByRole('button', { name: 'Analyze IOCs' })
  await expect(analyzeButton).toBeEnabled({ timeout: 15_000 })

  await page.getByRole('button', { name: /CrowdStrike/ }).click()

  const cleanupTrigger = page.getByRole('button', { name: 'Having duplicate indicator errors? Clean & re-export' })
  await expect(cleanupTrigger).toBeDisabled()

  await page.getByPlaceholder('Paste IOC text here').fill([MD5_VALUE, SHA256_VALUE, IPV4_VALUE].join('\n'))
  await analyzeButton.click()
  await expect(page.getByRole('heading', { name: 'Detected Indicators' })).toBeVisible()

  const firstExportDownload = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export CrowdStrike CSV' }).first().click()
  await firstExportDownload

  await expect(cleanupTrigger).toBeEnabled()
  await cleanupTrigger.click()

  await expect(page.getByRole('heading', { name: 'Remove CrowdStrike Duplicates' })).toBeVisible()

  // MD5_VALUE arrives via a full explicit Duplicate message; SHA256_VALUE is pasted as a bare
  // value with no Warning/Details text at all - this is the key regression this feature fixes.
  // UNRELATED_SHA256_VALUE was never part of the export and must remain unmatched. IPV4_VALUE is
  // never mentioned in the paste at all and must survive into the retry export.
  const pastedText = [
    "Warning: Duplicate type: 'md5' and value: '" + MD5_VALUE + "' combination.",
    SHA256_VALUE,
    UNRELATED_SHA256_VALUE,
  ].join('\n')
  await page.getByPlaceholder('Paste CrowdStrike error report here...').fill(pastedText)
  await page.getByRole('button', { name: 'Analyze Report' }).click()

  await expect(page.getByText('3 indicator values detected')).toBeVisible()
  await expect(page.getByText('2 matched the previous export')).toBeVisible()
  await expect(page.getByText('1 unmatched')).toBeVisible()

  const retryDownloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Re-export without 2 duplicates' }).click()
  const retryDownload = await retryDownloadPromise

  expect(retryDownload.suggestedFilename()).toBe('crowdstrike-iocs-retry.csv')
  const retryCsv = readFileSync(await retryDownload.path(), 'utf8')
  expect(retryCsv).not.toContain(MD5_VALUE)
  expect(retryCsv).not.toContain(SHA256_VALUE)
  expect(retryCsv).toContain(IPV4_VALUE)

  // The modal closes itself after a successful retry export.
  await expect(page.getByRole('heading', { name: 'Remove CrowdStrike Duplicates' })).toBeHidden()

  // Switching back to Defender hides the CrowdStrike-only cleanup trigger and import guidance.
  await page.getByRole('button', { name: /Microsoft Defender/ }).click()
  await expect(page.getByRole('button', { name: 'Having duplicate indicator errors? Clean & re-export' })).toBeHidden()
  await expect(page.getByText('When importing to CrowdStrike, use')).toBeHidden()
})
