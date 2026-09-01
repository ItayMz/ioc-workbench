import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { EXPIRATION_MODE, EXPIRATION_MODE_OPTIONS } from './exportExpiration.js'

const indicatorResultsPath = resolve(process.cwd(), 'src/components/IndicatorResults.jsx')
const kqlCardsPath = resolve(process.cwd(), 'src/components/KqlCards.jsx')
const additionalInvestigationCardPath = resolve(process.cwd(), 'src/components/AdditionalInvestigationCard.jsx')
const crowdStrikeQueryCardPath = resolve(process.cwd(), 'src/components/CrowdStrikeQueryCard.jsx')
const crowdStrikeResultsPath = resolve(process.cwd(), 'src/components/CrowdStrikeResults.jsx')
const controlPanelPath = resolve(process.cwd(), 'src/components/ControlPanel.jsx')
const themedSelectPath = resolve(process.cwd(), 'src/components/ThemedSelect.jsx')
const floatingExportBarPath = resolve(process.cwd(), 'src/components/FloatingExportBar.jsx')
const loadingSpinnerPath = resolve(process.cwd(), 'src/components/LoadingSpinner.jsx')
const exportSuccessBannerPath = resolve(process.cwd(), 'src/components/ExportSuccessBanner.jsx')
const appPath = resolve(process.cwd(), 'src/App.jsx')
const summaryCardsPath = resolve(process.cwd(), 'src/components/SummaryCards.jsx')
const appStylesPath = resolve(process.cwd(), 'src/styles/app.css')
const analystPlaybookPath = resolve(process.cwd(), 'src/components/AnalystPlaybook.jsx')
const aboutDialogPath = resolve(process.cwd(), 'src/components/AboutDialog.jsx')
const indicatorPresentationPath = resolve(process.cwd(), 'src/services/indicatorPresentation.js')
const infrastructureWarningBannerPath = resolve(process.cwd(), 'src/components/InfrastructureWarningBanner.jsx')
const blockingDecisionPath = resolve(process.cwd(), 'src/services/blockingDecision.js')
const defenderCsvPath = resolve(process.cwd(), 'src/services/defenderCsv.js')
const crowdstrikeBlockingExportPath = resolve(process.cwd(), 'src/services/crowdstrikeBlockingExport.js')
const qradarExportPath = resolve(process.cwd(), 'src/services/qradarExport.js')
const infrastructureGuardPath = resolve(process.cwd(), 'src/services/infrastructureGuard.js')
const exportExpirationPath = resolve(process.cwd(), 'src/services/exportExpiration.js')
const expirationPolicyPath = resolve(process.cwd(), 'src/services/expirationPolicy.js')
const sessionIdlePath = resolve(process.cwd(), 'src/services/sessionIdle.js')
const defenderExportNoticePath = resolve(process.cwd(), 'src/services/defenderExportNotice.js')
const additionalInvestigationGuidancePath = resolve(process.cwd(), 'src/services/additionalInvestigationGuidance.js')
const globalFileDropHookPath = resolve(process.cwd(), 'src/hooks/useGlobalFileDrop.js')
const sessionIdleHookPath = resolve(process.cwd(), 'src/hooks/useSessionIdle.js')
const expirationPolicyHookPath = resolve(process.cwd(), 'src/hooks/useExpirationPolicy.js')

test('Detected Indicators controls use chip filters and a unified copy action', () => {
  const componentSource = readFileSync(indicatorResultsPath, 'utf8')

  assert.equal(componentSource.includes('className="indicator-controls"'), true)
  assert.equal(componentSource.includes('className="indicator-mode-toggle"'), true)
  assert.equal(componentSource.includes('className="indicator-copy-controls"'), true)
  assert.equal(componentSource.includes('className="indicator-copy-chip-row"'), true)
  assert.equal(componentSource.includes('ioc-filter-chip${isSelected ? \' active\' : \'\'}'), true)
  assert.equal(componentSource.includes('className="copy-selected-button"'), true)
  assert.equal(componentSource.includes('Copy Selected IOCs'), true)
  assert.equal(componentSource.includes('Handled by Us'), false)
  assert.equal(componentSource.includes('Customer Action Required'), false)
})

test('Detected Indicators copy actions use selected chip state and reset defaults on new data', () => {
  const componentSource = readFileSync(indicatorResultsPath, 'utf8')

  assert.equal(componentSource.includes('const [selectedCopyFilterKeys, setSelectedCopyFilterKeys] = useState(() => getDefaultSelectedIndicatorCopyKeys(workflowMode, visibleCopyFilters))'), true)
  assert.equal(componentSource.includes('setSelectedCopyFilterKeys(getDefaultSelectedIndicatorCopyKeys(workflowMode, visibleCopyFilters))'), true)
  assert.equal(componentSource.includes('const [selectedCopyButtonCopied, setSelectedCopyButtonCopied] = useState(false)'), true)
  assert.equal(componentSource.includes("selectedCopyButtonCopied ? '✓ Copied' : 'Copy Selected IOCs'"), true)
  assert.equal(componentSource.includes('buildSelectedIndicatorCopyPayload(groupedIndicators, displayMode, selectedCopyFilterKeys)'), true)
  assert.equal(componentSource.includes('setSelectedCopyButtonCopied(true)'), true)
  assert.equal(componentSource.includes('onIocListCopied?.()'), false)
  assert.equal(componentSource.includes('splitIndicatorGroupsByHandling'), false)
  assert.equal(componentSource.includes('buildHandlingCopyPayload'), false)
  assert.equal(componentSource.includes('copySingleGroup'), true)
})

test('responsive control wrapper styles exist for clean wrapping on mobile', () => {
  const cssSource = readFileSync(appStylesPath, 'utf8')

  assert.equal(cssSource.includes('.indicator-controls {'), true)
  assert.equal(cssSource.includes('.indicator-copy-controls {'), true)
  assert.equal(cssSource.includes('.indicator-copy-chip-row {'), true)
  assert.equal(cssSource.includes('.copy-selected-button {'), true)
  assert.equal(cssSource.includes('@media (max-width: 720px)'), true)
})

test('KQL cards provide temporary copied state UI and restore button text after timeout', () => {
  const source = readFileSync(kqlCardsPath, 'utf8')

  assert.equal(source.includes("'Copy KQL'"), true)
  assert.equal(source.includes("'Copied ✓'"), true)
  assert.equal(source.includes('Copied!'), true)
  assert.equal(source.includes('KQL_COPY_RESET_MS = 1800'), true)
  assert.equal(source.includes('setTimeout(() => {'), true)
})

test('KQL copy flow does not use alert and keeps per-card copied state keyed by card key', () => {
  const source = readFileSync(kqlCardsPath, 'utf8')

  assert.equal(source.includes('alert('), false)
  assert.equal(source.includes('[cardKey]: true'), true)
  assert.equal(source.includes('[cardKey]: false'), true)
  assert.equal(source.includes('catch {'), true)
})

test('additional investigation card includes required title and message-only guidance', () => {
  const source = readFileSync(additionalInvestigationCardPath, 'utf8')

  assert.equal(source.includes('Additional Investigation Required'), true)
  assert.equal(source.includes('additional-investigation-card'), true)
  assert.equal(source.includes('{message}'), true)
  assert.equal(source.includes('Copy Emails'), false)
  assert.equal(source.includes('sender-email-list'), false)
})

test('workflow selector uses badge buttons for Microsoft Defender and CrowdStrike only', () => {
  const source = readFileSync(controlPanelPath, 'utf8')

  assert.equal(source.includes('className="workflow-selector"'), true)
  assert.equal(source.includes('workflow-badge-button'), true)
  assert.equal(source.includes('onWorkflowModeChange(WORKFLOW_MODE.DEFENDER)'), true)
  assert.equal(source.includes('onWorkflowModeChange(WORKFLOW_MODE.CROWDSTRIKE)'), true)
  assert.equal(source.includes('Microsoft Defender'), true)
  assert.equal(source.includes('CrowdStrike'), true)
  assert.equal(source.includes('workflowModeSelect'), false)
})

test('Control panel places Analyze IOCs action in the intake section', () => {
  const source = readFileSync(controlPanelPath, 'utf8')

  assert.equal(source.includes('className="button-row intake-primary-action"'), true)
  assert.equal(source.includes('sticky-action-bar'), false)
  assert.equal(source.includes("{processingInFlight ? 'Analyzing IOCs...' : 'Analyze IOCs'}"), true)
  assert.equal(source.includes('onClick={onProcess}'), true)
  assert.equal(source.includes('onClick={onExport}'), true)
  assert.equal(source.includes('onClick={onCrowdStrikeExport}'), true)
  assert.equal(source.includes('onClick={onSecondaryExport}'), true)
  assert.equal(source.includes('button-clear'), true)
})

test('Action-row sticky positioning styles are removed and floating export styles are defined', () => {
  const cssSource = readFileSync(appStylesPath, 'utf8')

  assert.equal(cssSource.includes('.sticky-action-bar {'), false)
  assert.equal(cssSource.includes('position: sticky;'), false)
  assert.equal(cssSource.includes('.floating-export-bar {'), true)
  assert.equal(cssSource.includes('position: fixed;'), true)
  assert.equal(cssSource.includes('aria-label="Quick export actions"'), false)
})

test('Control panel renders Campaign name input only in Defender workflow', () => {
  const source = readFileSync(controlPanelPath, 'utf8')

  assert.equal(source.includes('showDefenderControls && ('), true)
  assert.equal(source.includes('htmlFor="campaignNameInput"'), true)
  assert.equal(source.includes('id="campaignNameInput"'), true)
})

test('Control panel renders CrowdStrike severity and description configuration', () => {
  const source = readFileSync(controlPanelPath, 'utf8')

  assert.equal(source.includes('id="crowdstrikeSeverity"'), true)
  assert.equal(source.includes('id="crowdstrikeDescription"'), true)
  assert.equal(source.includes('id="crowdstrikeDomainExportToggle"'), true)
  assert.equal(source.includes('Include domains in CrowdStrike export'), true)
  assert.equal(source.includes('onIncludeDomainsInCrowdStrikeExportChange'), true)
  assert.equal(source.includes('onCrowdStrikeSeverityChange'), true)
  assert.equal(source.includes('onCrowdStrikeDescriptionChange'), true)
  assert.equal(source.includes('onValueChange={onCrowdStrikeSeverityChange}'), true)
})

test('Control panel renders persistent CrowdStrike eligibility note with explicit IOC scope', () => {
  const source = readFileSync(controlPanelPath, 'utf8')

  assert.equal(source.includes('crowdstrike-eligibility-note'), true)
  assert.equal(source.includes('NOTE'), true)
  assert.equal(source.includes('Only IPv4, MD5, and SHA256 indicators are eligible for the CrowdStrike monitoring/blocking CSV.'), true)
  assert.equal(source.includes('Other detected indicator types remain available under Detected Indicators and are included in the Advanced Event Search query, but they will not appear in the CSV export.'), true)
})

test('Themed select uses Radix portal and forced downward popper placement', () => {
  const source = readFileSync(themedSelectPath, 'utf8')

  assert.equal(source.includes('modal={false}'), false)
  assert.equal(source.includes('const [open, setOpen] = useState(false)'), true)
  assert.equal(source.includes('onOpenChange={handleOpenChange}'), true)
  assert.equal(source.includes('document.body.removeAttribute(\'data-scroll-locked\')'), true)
  assert.equal(source.includes("window.addEventListener('wheel', forwardWheelToDocument, { capture: true, passive: false })"), true)
  assert.equal(source.includes('<Select.Portal>'), true)
  assert.equal(source.includes('<Select.Content'), true)
  assert.equal(source.includes('position="popper"'), true)
  assert.equal(source.includes('side="bottom"'), true)
  assert.equal(source.includes('align="start"'), true)
  assert.equal(source.includes('avoidCollisions={false}'), true)
  assert.equal(source.includes('sideOffset={6}'), true)
  assert.equal(source.includes('Select.ItemIndicator'), true)
})

test('Control panel keeps canonical default category values while using explicit display-label options', () => {
  const source = readFileSync(controlPanelPath, 'utf8')

  assert.equal(source.includes('options={DEFENDER_CATEGORY_OPTIONS}'), true)
  assert.equal(source.includes('onValueChange={onDefaultCategoryChange}'), true)
})

test('Control panel uses a value-preserving severity select handler', () => {
  const source = readFileSync(controlPanelPath, 'utf8')

  assert.equal(source.includes('onValueChange={onCrowdStrikeSeverityChange}'), true)
})

test('App does not render a standalone Export Actions section', () => {
  const source = readFileSync(appPath, 'utf8')

  assert.equal(source.includes('className="card export-actions-panel"'), false)
  assert.equal(source.includes('Export Actions'), false)
})

test('App wires workflow mode and keeps Defender/CrowdStrike outputs isolated', () => {
  const source = readFileSync(appPath, 'utf8')

  assert.equal(source.includes('const [workflowMode, setWorkflowMode] = useState(WORKFLOW_MODE.DEFENDER)'), true)
  assert.equal(source.includes('displayedWorkflowPresentation.isDefender ? ('), true)
  assert.equal(source.includes('<KqlCards'), true)
  assert.equal(source.includes('queries={parseResult.kqlQueries}'), true)
  assert.equal(source.includes('<CrowdStrikeResults'), true)
  assert.equal(source.includes('<CrowdStrikeBlockingExport'), false)
  assert.equal(source.includes('<QradarExport'), false)
})

test('App shows Detected Indicators as a shared workflow-independent section only when detected IOC groups exist', () => {
  const source = readFileSync(appPath, 'utf8')

  assert.equal(source.includes('const detectedIndicators = getDetectedIndicators(parseResult?.indicators)'), true)
  assert.equal(source.includes('const showIndicatorResults = Boolean(parseResult) && detectedIndicators.length > 0 && !isProcessingInputs'), true)
  assert.equal(source.includes('{showIndicatorResults && ('), true)
  assert.equal(source.includes('<IndicatorResults'), true)
  assert.equal(source.includes('indicators={parseResult.indicators}'), true)
  assert.equal(source.includes('workflowMode={displayedWorkflowPresentation.mode}'), true)
  assert.equal(source.includes('{workflowPresentation.isDefender && <IndicatorResults indicators={parseResult.indicators} />}'), false)
})

test('App computes floating export bar visibility based on export readiness and ControlPanel intersection', () => {
  const source = readFileSync(appPath, 'utf8')

  assert.equal(source.includes('const [isControlPanelVisible, setIsControlPanelVisible] = useState(true)'), true)
  assert.equal(source.includes('const hasQuickExportReady = Boolean(parseResult) && !isProcessingInputs && (hasDefenderQuickExport || hasCrowdStrikeQuickExport)'), true)
  assert.equal(source.includes('const shouldReserveFloatingExportSpace = hasQuickExportReady'), true)
  assert.equal(source.includes('const showFloatingExportBar = hasQuickExportReady && !isControlPanelVisible'), true)
  assert.equal(source.includes('new IntersectionObserver('), true)
  assert.equal(source.includes('setIsControlPanelVisible((current) => (current === nextVisible ? current : nextVisible))'), true)
  assert.equal(source.includes("rootMargin: '0px 0px -72px 0px'"), true)
  assert.equal(source.includes('observer.observe(observedElement)'), true)
})

test('App wires floating export bar to existing export handlers and smooth back-to-top action', () => {
  const source = readFileSync(appPath, 'utf8')

  assert.equal(source.includes('<FloatingExportBar'), true)
  assert.equal(source.includes('visible={showFloatingExportBar}'), true)
  assert.equal(source.includes('isDefenderMode={displayedWorkflowPresentation.isDefender}'), true)
  assert.equal(source.includes('onDefenderExport={handleDefenderExport}'), true)
  assert.equal(source.includes('onCrowdStrikeExport={handleCrowdStrikeExport}'), true)
  assert.equal(source.includes('onQradarExport={handleQradarExport}'), true)
  assert.equal(source.includes('crowdStrikeExportDisabled={crowdStrikeExportDisabled}'), true)
  assert.equal(source.includes('qradarExportDisabled={qradarExportDisabled}'), true)
  assert.equal(source.includes('target.scrollIntoView({ behavior: \'smooth\', block: \'start\' })'), true)
  assert.equal(source.includes('window.scrollTo({ top: 0, behavior: \'smooth\' })'), true)
})

test('Floating export bar component renders workflow-specific actions and keyboard-accessible controls', () => {
  const source = readFileSync(floatingExportBarPath, 'utf8')

  assert.equal(source.includes('aria-label="Quick export actions"'), true)
  assert.equal(source.includes('Ready for export'), true)
  assert.equal(source.includes('{isDefenderMode ? ('), true)
  assert.equal(source.includes('onClick={onDefenderExport}'), true)
  assert.equal(source.includes('onClick={onCrowdStrikeExport}'), true)
  assert.equal(source.includes('onClick={onQradarExport}'), true)
  assert.equal(source.includes('disabled={crowdStrikeExportDisabled}'), true)
  assert.equal(source.includes('disabled={qradarExportDisabled}'), true)
  assert.equal(source.includes('aria-label="Back to top"'), true)
  assert.equal(source.includes('type="button"'), true)
})

test('App wires up global file drag-and-drop via the useGlobalFileDrop hook', () => {
  const source = readFileSync(appPath, 'utf8')

  assert.equal(source.includes("import { useGlobalFileDrop } from './hooks/useGlobalFileDrop.js'"), true)
  assert.equal(source.includes('const isGlobalFileDragActive = useGlobalFileDrop(handleUpload)'), true)
  assert.equal(source.includes('className="global-file-drop-overlay"'), true)
  assert.equal(source.includes('DROP FILES ANYWHERE'), true)

  // The extraction should have actually moved the implementation out, not just added a
  // wrapper - App.jsx must no longer contain the raw drag/drop event-handling logic itself.
  assert.equal(source.includes('function hasFilesInDataTransfer'), false)
  assert.equal(source.includes("window.addEventListener('dragenter'"), false)
})

test('useGlobalFileDrop hook implements drag counter, file-only filtering, and hands off dropped files', () => {
  const source = readFileSync(globalFileDropHookPath, 'utf8')

  assert.equal(source.includes('export function hasFilesInDataTransfer(dataTransfer)'), true)
  assert.equal(source.includes("Array.from(dataTransfer.types || []).includes('Files')"), true)
  assert.equal(source.includes('export function useGlobalFileDrop(onFilesDropped)'), true)
  assert.equal(source.includes('const [isActive, setIsActive] = useState(false)'), true)
  assert.equal(source.includes('const dragDepthRef = useRef(0)'), true)
  assert.equal(source.includes('dragDepthRef.current += 1'), true)
  assert.equal(source.includes('dragDepthRef.current = Math.max(0, dragDepthRef.current - 1)'), true)
  assert.equal(source.includes("window.addEventListener('dragenter', handleDragEnter, true)"), true)
  assert.equal(source.includes("window.addEventListener('dragover', handleDragOver, true)"), true)
  assert.equal(source.includes("window.addEventListener('dragleave', handleDragLeave, true)"), true)
  assert.equal(source.includes("window.addEventListener('drop', handleDrop, true)"), true)
  assert.equal(source.includes('event.preventDefault()'), true)
  assert.equal(source.includes('await onFilesDropped(files)'), true)
  assert.equal(source.includes('return isActive'), true)
})

test('Global drop overlay styles are full-page, dark, and readable with reduced-motion support', () => {
  const cssSource = readFileSync(appStylesPath, 'utf8')

  assert.equal(cssSource.includes('.global-file-drop-overlay {'), true)
  assert.equal(cssSource.includes('position: fixed;'), true)
  assert.equal(cssSource.includes('inset: 0;'), true)
  assert.equal(cssSource.includes('backdrop-filter: blur(5px);'), true)
  assert.equal(cssSource.includes('animation: global-drop-overlay-in 140ms ease-out;'), true)
  assert.equal(cssSource.includes('.global-file-drop-panel {'), true)
  assert.equal(cssSource.includes('border: 1px solid rgba(96, 165, 250, 0.62);'), false)
  assert.equal(cssSource.includes('background: linear-gradient(160deg, rgba(10, 20, 38, 0.92) 0%, rgba(8, 17, 31, 0.9) 100%);'), false)
  assert.equal(cssSource.includes('box-shadow: 0 0 0 1px rgba(96, 165, 250, 0.26), 0 14px 34px rgba(2, 6, 18, 0.62);'), false)
  assert.equal(cssSource.includes('.global-file-drop-title {'), true)
  assert.equal(cssSource.includes('font-weight: 700;'), true)
  assert.equal(cssSource.includes('text-transform: uppercase;'), true)
  assert.equal(cssSource.includes('@media (prefers-reduced-motion: reduce)'), true)
  assert.equal(cssSource.includes('.global-file-drop-overlay {'), true)
  assert.equal(cssSource.includes('animation: none;'), true)
})

test('Detected Indicators render order stays between Detection Summary and workflow-specific outputs for both workflows', () => {
  const source = readFileSync(appPath, 'utf8')

  const summaryIndex = source.indexOf('<SummaryCards')
  const indicatorIndex = source.indexOf('<IndicatorResults')
  const kqlIndex = source.indexOf('queries={parseResult.kqlQueries}')
  const crowdStrikeIndex = source.indexOf('<CrowdStrikeResults')

  assert.equal(summaryIndex > -1, true)
  assert.equal(indicatorIndex > -1, true)
  assert.equal(kqlIndex > -1, true)
  assert.equal(crowdStrikeIndex > -1, true)
  assert.equal(summaryIndex < indicatorIndex, true)
  assert.equal(indicatorIndex < kqlIndex, true)
  assert.equal(indicatorIndex < crowdStrikeIndex, true)
})

test('Indicator copy affordances remain available', () => {
  const source = readFileSync(indicatorResultsPath, 'utf8')

  assert.equal(source.includes('Copy Selected IOCs'), true)
  assert.equal(source.includes('aria-label="Filter IOC types to copy"'), true)
  assert.equal(source.includes('aria-pressed={isSelected}'), true)
  assert.equal(source.includes('onClick={copySelectedIndicators}'), true)
  assert.equal(source.includes('group-copy-button'), true)
  assert.equal(source.includes('aria-label={`Copy ${group.label} indicators`}'), true)
  assert.equal(source.includes('event.stopPropagation()'), true)
  assert.equal(source.includes('ioc-filter-chip-check'), true)
})

test('Detected indicator groups use per-group animated panels with aria-hidden state', () => {
  const source = readFileSync(indicatorResultsPath, 'utf8')

  assert.equal(source.includes('const INDICATOR_PANEL_FAST_PATH_THRESHOLD = 48'), false)
  assert.equal(source.includes('const LARGE_PANEL_TRANSITION_MS = 160'), false)
  assert.equal(source.includes('const GROUP_PANEL_TRANSITION_MS = 160'), true)
  assert.equal(source.includes("const isExpanded = Boolean(expandedGroups[group.label])"), true)
  assert.equal(source.includes('const shouldRenderPanel = Boolean(groupPanelPresence[group.label]) || isExpanded'), true)
  assert.equal(source.includes('const isPanelVisible = Boolean(groupPanelVisible[group.label])'), true)
  assert.equal(source.includes('requestAnimationFrame(() => {'), true)
  assert.equal(source.includes('setTimeout(() => {'), true)
  assert.equal(source.includes('scrollHeight'), false)
  assert.equal(source.includes('bindSmallPanelInnerRef'), false)
  assert.equal(source.includes('indicator-group-panel-large'), false)
  assert.equal(source.includes("indicator-group-panel${isPanelVisible ? ' visible' : ''}"), true)
  assert.equal(source.includes('aria-hidden={!isExpanded}'), true)
  assert.equal(source.includes('id={groupElementId}'), true)
})

test('Detected indicator styles keep sibling cards independent and animate expand/collapse smoothly', () => {
  const cssSource = readFileSync(appStylesPath, 'utf8')

  assert.equal(cssSource.includes('align-items: start;'), true)
  assert.equal(cssSource.includes('.indicator-group-panel {'), true)
  assert.equal(cssSource.includes('max-height: 0;'), false)
  assert.equal(cssSource.includes('grid-template-rows'), false)
  assert.equal(cssSource.includes('contain: layout paint;'), false)
  assert.equal(cssSource.includes('.indicator-group-panel.visible {'), true)
  assert.equal(cssSource.includes('transition-property: opacity, transform;'), true)
  assert.equal(cssSource.includes('transition-duration: 160ms;'), true)
  assert.equal(cssSource.includes('transform: translateY(-6px);'), true)
  assert.equal(cssSource.includes('.indicator-group-panel-large'), false)
})

test('Expanded header feedback relies on chevron and subtle border state rather than pressed-style fill', () => {
  const componentSource = readFileSync(indicatorResultsPath, 'utf8')
  const cssSource = readFileSync(appStylesPath, 'utf8')

  assert.equal(componentSource.includes('className={`indicator-chevron${isExpanded ? \' expanded\' : \'\'}`}'), true)
  assert.equal(cssSource.includes('.indicator-group.expanded .indicator-group-toggle {'), true)
  assert.equal(cssSource.includes('background: rgba(28, 48, 86, 0.9);'), true)
})

test('CrowdStrike layout order is detection summary then query then sender card', () => {
  const source = readFileSync(appPath, 'utf8')

  const parseResultBlockIndex = source.indexOf('{parseResult && !isProcessingInputs && (')
  const summaryIndex = source.indexOf('<SummaryCards')
  const crowdStrikeBranchIndex = source.indexOf(') : (')
  const queryIndex = source.indexOf('<CrowdStrikeResults', crowdStrikeBranchIndex)
  const senderIndex = source.indexOf('<AdditionalInvestigationCard message={additionalInvestigationMessage} />', queryIndex)

  assert.equal(parseResultBlockIndex > -1, true)
  assert.equal(summaryIndex > -1, true)
  assert.equal(crowdStrikeBranchIndex > -1, true)
  assert.equal(queryIndex > -1, true)
  assert.equal(senderIndex > -1, true)
  assert.equal(parseResultBlockIndex < summaryIndex, true)
  assert.equal(summaryIndex < queryIndex, true)
  assert.equal(queryIndex < senderIndex, true)
})

test('Export Summary and Recent Activity sections are removed from App layout', () => {
  const source = readFileSync(appPath, 'utf8')

  assert.equal(source.includes('<ExportSummaryCards'), false)
  assert.equal(source.includes('<RecentActivity'), false)
})

test('CrowdStrike query card includes required title description and compact copyable query output', () => {
  const source = readFileSync(crowdStrikeQueryCardPath, 'utf8')

  assert.equal(source.includes('Advanced Event Search Query'), true)
  assert.equal(source.includes('Search all detected indicators in CrowdStrike Advanced Event Search.'), true)
  assert.equal(source.includes('Copy Query'), true)
  assert.equal(source.includes('IOC count:'), false)
  assert.equal(source.includes('IOC types:'), false)
})

test('CrowdStrike query copy payload exactly matches displayed query and raises success callback', () => {
  const source = readFileSync(crowdStrikeQueryCardPath, 'utf8')

  assert.equal(source.includes('navigator.clipboard.writeText(queryData.query)'), true)
  assert.equal(source.includes('<pre className="query-block query-block-single-line">{queryData.query}</pre>'), true)
  assert.equal(source.includes('onCopySuccess?.()'), true)
})

test('CrowdStrike results render improved empty-state wording', () => {
  const source = readFileSync(crowdStrikeResultsPath, 'utf8')

  assert.equal(source.includes('No CrowdStrike sweep query available.'), true)
})

test('CrowdStrike and QRadar configuration cards are removed from results area', () => {
  const source = readFileSync(appPath, 'utf8')

  assert.equal(source.includes('CrowdStrike Blocking Export'), false)
  assert.equal(source.includes('QRadar Blocking Export'), false)
  assert.equal(source.includes('<CrowdStrikeBlockingExport'), false)
  assert.equal(source.includes('<QradarExport'), false)
})

test('Detection Summary includes Export Eligibility subsection labels and note', () => {
  const source = readFileSync(summaryCardsPath, 'utf8')

  assert.equal(source.includes('Export Eligibility'), true)
  assert.equal(source.includes('CrowdStrike CSV Export'), true)
  assert.equal(source.includes('QRadar Eligible IPs'), true)
  assert.equal(source.includes('The CrowdStrike CSV export will contain'), true)
})

test('App shows query copy toasts and uses export success banner for export confirmations', () => {
  const source = readFileSync(appPath, 'utf8')
  const bannerSource = readFileSync(exportSuccessBannerPath, 'utf8')

  assert.equal(source.includes("✓ Query copied"), false)
  assert.equal(source.includes('onIocListCopied={() => {'), false)
  assert.equal(source.includes('onQueryCopied={() => {'), false)
  assert.equal(source.includes('showExportSuccessBanner({'), true)
  assert.equal(source.includes("Microsoft Defender IOC CSV exported successfully"), true)
  assert.equal(source.includes("CrowdStrike IOC CSV exported successfully"), true)
  assert.equal(source.includes("QRadar IOC CSV exported successfully"), true)
  assert.equal(source.includes('<ExportSuccessBanner'), true)
  assert.equal(source.includes('banner={exportSuccessBanner}'), true)
  assert.equal(source.includes('onClose={dismissExportSuccessBanner}'), true)
  assert.equal(bannerSource.includes('function ExportSuccessBanner({ banner, isClosing = false, onClose })'), true)
  assert.equal(source.includes('<ToastMessage toast={toast} />'), true)
})

test('export success banner shows a title and details line', () => {
  const source = readFileSync(exportSuccessBannerPath, 'utf8')

  assert.equal(source.includes('export-success-title'), true)
  assert.equal(source.includes('export-success-details'), true)
})

test('App stores a transient export success banner instead of persistent export summaries', () => {
  const source = readFileSync(appPath, 'utf8')

  assert.equal(source.includes('const [exportSuccessBanner, setExportSuccessBanner] = useState(null)'), true)
  assert.equal(source.includes('setExportSuccessBanner(null)'), true)
  assert.equal(source.includes('exportSummaries'), false)
})

test('App preserves existing export handlers while moving CrowdStrike controls to ControlPanel', () => {
  const source = readFileSync(appPath, 'utf8')

  assert.equal(source.includes('const handleCrowdStrikeExport = () => {'), true)
  assert.equal(source.includes('const handleQradarExport = () => {'), true)
  assert.equal(source.includes('exportCrowdStrikeBlockingCsv'), true)
  assert.equal(source.includes('exportQradarCsv'), true)
})

test('App keeps CrowdStrike include-domains toggle as export-only state and resets it on clear', () => {
  const source = readFileSync(appPath, 'utf8')

  assert.equal(source.includes('const [includeDomainsInCrowdStrikeExport, setIncludeDomainsInCrowdStrikeExport] = useState(false)'), true)
  assert.equal(source.includes('includeDomains: includeDomainsInCrowdStrikeExport'), true)
  assert.equal(source.includes('onIncludeDomainsInCrowdStrikeExportChange={setIncludeDomainsInCrowdStrikeExport}'), true)
  assert.equal(source.includes('setIncludeDomainsInCrowdStrikeExport(false)'), true)
})

test('copy chip selection stays independent from CrowdStrike export configuration', () => {
  const appSource = readFileSync(appPath, 'utf8')
  const componentSource = readFileSync(indicatorResultsPath, 'utf8')

  assert.equal(appSource.includes('workflowMode={displayedWorkflowPresentation.mode}'), true)
  assert.equal(appSource.includes('includeDomainsInCrowdStrikeExport={includeDomainsInCrowdStrikeExport}'), true)
  assert.equal(appSource.includes('<IndicatorResults'), true)
  assert.equal(appSource.includes('workflowMode={displayedWorkflowPresentation.mode}'), true)
  assert.equal(componentSource.includes('includeDomainsInCrowdStrikeExport'), false)
})

test('App preserves Campaign Name state across workflow switching', () => {
  const source = readFileSync(appPath, 'utf8')

  assert.equal(source.includes('const [campaignName, setCampaignName] = useState(\'\')'), true)
  assert.equal(source.includes('onCampaignNameChange={setCampaignName}'), true)
  assert.equal(source.includes('setCampaignName(\'\')'), true)
})

test('Clear handler resets lookback to configured default', () => {
  const source = readFileSync(appPath, 'utf8')

  assert.equal(source.includes('setLookbackDays(DEFAULT_LOOKBACK_DAYS)'), true)
})

test('App renders sender email card only in CrowdStrike workflow when sender addresses are present', () => {
  const source = readFileSync(appPath, 'utf8')

  assert.equal(source.includes('buildAdditionalInvestigationMessage(parseResult?.indicators)'), true)
  assert.equal(source.includes('displayedWorkflowPresentation.isDefender ? ('), true)
  assert.equal(source.includes('<KqlCards'), true)
  assert.equal(source.includes('queries={parseResult.kqlQueries}'), true)
  assert.equal(source.includes('<AdditionalInvestigationCard message={additionalInvestigationMessage} />'), true)
  assert.equal(source.includes('<SenderEmailInfoCard'), false)
})

test('App integrates analyst playbook below workflow outputs and uses builder service', () => {
  const source = readFileSync(appPath, 'utf8')

  assert.equal(source.includes('import AnalystPlaybook from'), true)
  assert.equal(source.includes('buildAnalystPlaybook'), true)
  assert.equal(source.includes('shouldShowAnalystPlaybook'), true)
  assert.equal(source.includes('{showAnalystPlaybook && <AnalystPlaybook playbook={playbook} />}'), true)
})

test('shared loading spinner component provides reusable message-based loading UI', () => {
  const source = readFileSync(loadingSpinnerPath, 'utf8')

  assert.equal(source.includes('function LoadingSpinner({ message, subtle = false })'), true)
  assert.equal(source.includes('<span className="loading-spinner" aria-hidden="true" />'), true)
  assert.equal(source.includes('<span>{message}</span>'), true)
})

test('App uses loading spinner during async processing and clears loading action state in success and failure flows', () => {
  const source = readFileSync(appPath, 'utf8')

  assert.equal(source.includes('<LoadingSpinner message={activeLoadingMessage} />'), true)
  assert.equal(source.includes("setActiveLoadingAction('processing')"), true)
  assert.equal(source.includes("setActiveLoadingAction('uploading')"), true)
  assert.equal(source.includes("setActiveLoadingAction('defender-export')"), true)
  assert.equal((source.match(/setActiveLoadingAction\(null\)/g) || []).length >= 3, true)
  assert.equal((source.match(/setActiveLoadingMessage\(''\)/g) || []).length >= 3, true)
})

test('Control panel only disables controls related to processing and upload operations', () => {
  const source = readFileSync(controlPanelPath, 'utf8')

  assert.equal(source.includes('const isProcessingInputs = processingInFlight || uploadingInFlight'), true)
  assert.equal(source.includes('disabled={isProcessingInputs}'), true)
  assert.equal(source.includes('disabled={backendActionsDisabled}'), true)
  assert.equal(source.includes("{processingInFlight ? 'Analyzing IOCs...' : 'Analyze IOCs'}"), true)
  assert.equal(source.includes('Paste IOC text or drag and drop CSV, XLSX, or TXT files onto the text area.'), true)
  assert.equal(source.includes('Drag and drop CSV, XLSX, or TXT files directly onto the IOC text area.'), false)
  assert.equal(source.includes('Total uploaded size:'), false)
  assert.equal(source.includes('onRegisterOpenFilePicker?.(openFilePicker)'), true)
})

test('workflow-specific results use transition container and only animate workflow content', () => {
  const appSource = readFileSync(appPath, 'utf8')
  const cssSource = readFileSync(appStylesPath, 'utf8')

  assert.equal(appSource.includes('workflow-content-transition workflow-content-transition-${workflowTransitionPhase}'), true)
  assert.equal(cssSource.includes('.workflow-content-transition {'), true)
  assert.equal(cssSource.includes('.workflow-transition-out {'), true)
  assert.equal(cssSource.includes('.workflow-transition-in {'), true)
  assert.equal(cssSource.includes('@keyframes workflow-fade-in'), false)
})

test('header is simplified and Ready to Analyze card is removed', () => {
  const appSource = readFileSync(appPath, 'utf8')

  assert.equal(appSource.includes('Built for SOC Operations'), true)
  assert.equal(appSource.includes('<h1>IOC Workbench</h1>'), true)
  assert.equal(appSource.includes('app-tagline'), false)
  assert.equal(appSource.includes('status-badge'), false)
  assert.equal(appSource.includes('EmptyState'), false)
})

test('parsing and clear flows are silent while copy/export confirmations remain', () => {
  const appSource = readFileSync(appPath, 'utf8')

  assert.equal(appSource.includes('✓ Parsing completed'), false)
  assert.equal(appSource.includes('✓ Clear completed'), false)
  assert.equal(appSource.includes('✓ Query copied'), false)
  assert.equal(appSource.includes('onQueryCopied={() => {'), false)
  assert.equal(appSource.includes('showExportSuccessBanner({'), true)
})

test('Analyst playbook component and styles include card sections without automatic badges', () => {
  const componentSource = readFileSync(analystPlaybookPath, 'utf8')
  const cssSource = readFileSync(appStylesPath, 'utf8')

  assert.equal(componentSource.includes('Analyst Playbook'), false)
  assert.equal(componentSource.includes('className="card analyst-playbook"'), true)
  assert.equal(componentSource.includes('className="playbook-section-heading"'), true)
  assert.equal(componentSource.includes('Completed automatically'), false)
  assert.equal(cssSource.includes('.analyst-playbook {'), true)
})

test('ignored items toggle and ignored panel are removed from detected indicators UI', () => {
  const source = readFileSync(indicatorResultsPath, 'utf8')

  assert.equal(source.includes('Show ignored items'), false)
  assert.equal(source.includes('Hide ignored items'), false)
  assert.equal(source.includes('ignored-panel'), false)
})

test('shared loading styles are centralized in app stylesheet', () => {
  const source = readFileSync(appStylesPath, 'utf8')

  assert.equal(source.includes('.loading-card {'), true)
  assert.equal(source.includes('.loading-spinner-row {'), true)
  assert.equal(source.includes('.loading-spinner {'), true)
})

test('KQL and CrowdStrike query copy failures surface user-facing error feedback', () => {
  const kqlSource = readFileSync(kqlCardsPath, 'utf8')
  const crowdStrikeSource = readFileSync(crowdStrikeQueryCardPath, 'utf8')

  assert.equal(kqlSource.includes("const KQL_COPY_ERROR_MESSAGE = 'Unable to copy query. Please try again.'"), true)
  assert.equal(kqlSource.includes('setCopyErrorVisible(true)'), true)
  assert.equal(kqlSource.includes('className="copy-toast copy-toast-error"'), true)
  assert.equal(kqlSource.includes('catch {'), true)

  assert.equal(crowdStrikeSource.includes("const COPY_ERROR_MESSAGE = 'Unable to copy query. Please try again.'"), true)
  assert.equal(crowdStrikeSource.includes('setCopyErrorVisible(true)'), true)
  assert.equal(crowdStrikeSource.includes('className="copy-toast copy-toast-error"'), true)
})

test('copy-confirmation button feedback uses a standardized 1800ms duration', () => {
  const indicatorResultsSource = readFileSync(indicatorResultsPath, 'utf8')
  const kqlSource = readFileSync(kqlCardsPath, 'utf8')
  const crowdStrikeSource = readFileSync(crowdStrikeQueryCardPath, 'utf8')

  assert.equal(indicatorResultsSource.includes('const COPY_FEEDBACK_RESET_MS = 1800'), true)
  assert.equal(kqlSource.includes('KQL_COPY_RESET_MS = 1800'), true)
  assert.equal(crowdStrikeSource.includes('const COPY_RESET_MS = 1800'), true)
})

test('control rows wrap on narrow viewports without changing desktop layout', () => {
  const cssSource = readFileSync(appStylesPath, 'utf8')
  const controlRowRule = cssSource.slice(cssSource.indexOf('.control-row {'), cssSource.indexOf('.control-row {') + 100)

  assert.equal(controlRowRule.includes('display: flex;'), true)
  assert.equal(controlRowRule.includes('flex-wrap: wrap;'), true)
  assert.equal(controlRowRule.includes('gap: 0.75rem;'), true)
})

test('disabled export actions explain why when the reason is meaningful', () => {
  const appSource = readFileSync(appPath, 'utf8')
  const controlPanelSource = readFileSync(controlPanelPath, 'utf8')
  const floatingExportBarSource = readFileSync(floatingExportBarPath, 'utf8')

  assert.equal(appSource.includes('const crowdStrikeExportTitle = !isDefenderExporting && crowdStrikeBlockingEligibleCount === 0'), true)
  assert.equal(appSource.includes("? 'No blockable IOCs detected.'"), true)
  assert.equal(
    appSource.includes(': (!isDefenderExporting && crowdStrikeBlockingEligibleCount > 0 ? getExpirationBlockedTitle(isExpirationValid) : undefined)'),
    true,
  )
  assert.equal(appSource.includes("const qradarExportTitle = !isDefenderExporting && qradarEligibleCount === 0 ? 'No IPv4 indicators are available for QRadar export.' : undefined"), true)
  // QRadar's disabled/title logic stays completely untouched by expiration - it is not a
  // CrowdStrike Export Settings field and must not be gated on expiration validity.
  assert.equal(appSource.includes("const qradarExportDisabled = isDefenderExporting || qradarEligibleCount === 0"), true)
  assert.equal(appSource.includes('qradarExpiration'), false)
  assert.equal(appSource.includes('exportTitle={defenderExportTitle}'), true)
  assert.equal(appSource.includes('crowdStrikeExportTitle={crowdStrikeExportTitle}'), true)
  assert.equal(appSource.includes('qradarExportTitle={qradarExportTitle}'), true)

  assert.equal(controlPanelSource.includes('title={exportTitle}'), true)
  assert.equal(controlPanelSource.includes('title={crowdStrikeExportTitle}'), true)
  assert.equal(controlPanelSource.includes('title={secondaryExportTitle}'), true)

  assert.equal(floatingExportBarSource.includes('title={crowdStrikeExportTitle}'), true)
  assert.equal(floatingExportBarSource.includes('title={qradarExportTitle}'), true)
})

test('Copy Selected IOCs button explains why it is disabled', () => {
  const source = readFileSync(indicatorResultsPath, 'utf8')

  assert.equal(source.includes("title={!hasSelectedCopyFilters ? 'Select at least one IOC type' : undefined}"), true)
})

test('indicator disclosure chevron reuses the shared SVG icon system', () => {
  const source = readFileSync(indicatorResultsPath, 'utf8')

  assert.equal(source.includes('<Icon name="chevron-down" className="inline-icon" />'), true)
  assert.equal(source.includes('▸'), false)
})

test('dismiss and remove controls reuse the shared close icon instead of a literal x', () => {
  const controlPanelSource = readFileSync(controlPanelPath, 'utf8')
  const exportSuccessBannerSource = readFileSync(exportSuccessBannerPath, 'utf8')

  assert.equal(controlPanelSource.includes('className="file-chip-remove"'), true)
  assert.equal(controlPanelSource.includes('<Icon name="close" className="inline-icon" />'), true)

  assert.equal(exportSuccessBannerSource.includes('className="export-success-close"'), true)
  assert.equal(exportSuccessBannerSource.includes('<Icon name="close" className="inline-icon" />'), true)
})

test('About dialog traps focus, focuses itself on open, and restores focus on close', () => {
  const source = readFileSync(aboutDialogPath, 'utf8')

  assert.equal(source.includes('previouslyFocusedElementRef.current = document.activeElement'), true)
  assert.equal(source.includes('closeButtonRef.current?.focus()'), true)
  assert.equal(source.includes("if (event.key !== 'Tab' || !dialogRef.current)"), true)
  assert.equal(source.includes('previouslyFocusedElementRef.current?.focus?.()'), true)
  assert.equal(source.includes('role="dialog"'), true)
  assert.equal(source.includes('aria-modal="true"'), true)
})

test('header reads as application chrome rather than a content card', () => {
  const appSource = readFileSync(appPath, 'utf8')
  const cssSource = readFileSync(appStylesPath, 'utf8')

  assert.equal(appSource.includes('<header className="top-header">'), true)
  assert.equal(appSource.includes('<header className="top-header card">'), false)

  const h1Rule = cssSource.slice(cssSource.indexOf('h1 {'), cssSource.indexOf('h1 {') + 80)
  assert.equal(h1Rule.includes('font-size: 1.5rem;'), true)
  assert.equal(h1Rule.includes('font-weight: 700;'), true)
})

test('workflow selector is a segmented control with per-workflow accent identity', () => {
  const controlPanelSource = readFileSync(controlPanelPath, 'utf8')
  const cssSource = readFileSync(appStylesPath, 'utf8')

  assert.equal(controlPanelSource.includes('workflow-badge-button workflow-badge-button-defender'), true)
  assert.equal(controlPanelSource.includes('workflow-badge-button workflow-badge-button-crowdstrike'), true)
  assert.equal(cssSource.includes('.workflow-badge-button-defender.active {'), true)
  assert.equal(cssSource.includes('.workflow-badge-button-crowdstrike.active {'), true)

  const trackRule = cssSource.slice(cssSource.indexOf('.workflow-selector {'), cssSource.indexOf('.workflow-selector {') + 200)
  assert.equal(trackRule.includes('border: 1px solid var(--border-subtle);'), true)
  assert.equal(trackRule.includes('border-radius: var(--radius-control);'), true)
})

test('Analysis Options section has a quiet top divider instead of a nested card', () => {
  const cssSource = readFileSync(appStylesPath, 'utf8')
  const rule = cssSource.slice(cssSource.indexOf('.analysis-options-heading-row {'), cssSource.indexOf('.analysis-options-heading-row {') + 150)

  assert.equal(rule.includes('border-top: 1px solid var(--border-subtle);'), true)
})

test('Defender heading and helper text are unchanged', () => {
  const source = readFileSync(controlPanelPath, 'utf8')

  assert.equal(source.includes("{showDefenderControls ? 'Defender Export Settings' : 'CrowdStrike Export Settings'}"), true)
  assert.equal(source.includes('These settings are applied to the generated Microsoft Defender IOC CSV file.'), true)
})

test('CrowdStrike section is renamed to CrowdStrike Export Settings with its own export-scoped helper text', () => {
  const source = readFileSync(controlPanelPath, 'utf8')

  // Exact heading text, and it is gone from the old generic "Analysis Options" label.
  assert.equal(source.includes("'CrowdStrike Export Settings'"), true)
  assert.equal(source.includes("'Analysis Options'"), false)

  // Exact helper text, mirroring the Defender helper's exact wording pattern.
  assert.equal(source.includes('These settings are applied to the generated CrowdStrike IOC CSV file.'), true)

  // Both headings share one heading element (one source of truth), not a duplicated section,
  // and both platforms' helper text render from the same unconditional shared paragraph
  // (a ternary inside one <p className="muted">, not two separately-gated helper elements).
  assert.equal((source.match(/analysis-options-heading-row/g) || []).length, 1)

  const headingRowIndex = source.indexOf('analysis-options-heading-row')
  const helperParagraphIndex = source.indexOf('<p className="muted">', headingRowIndex)
  const defenderHelperIndex = source.indexOf(
    "'These settings are applied to the generated Microsoft Defender IOC CSV file.'",
    helperParagraphIndex,
  )
  const crowdStrikeHelperIndex = source.indexOf(
    "'These settings are applied to the generated CrowdStrike IOC CSV file.'",
    defenderHelperIndex,
  )
  const helperParagraphCloseIndex = source.indexOf('</p>', crowdStrikeHelperIndex)

  assert.notEqual(headingRowIndex, -1)
  assert.notEqual(helperParagraphIndex, -1)
  assert.ok(defenderHelperIndex > helperParagraphIndex, 'Defender helper text must be inside the shared helper paragraph')
  assert.ok(crowdStrikeHelperIndex > defenderHelperIndex, 'CrowdStrike helper text must follow Defender helper text in the same ternary')
  assert.ok(helperParagraphCloseIndex > crowdStrikeHelperIndex, 'both helper strings must close within the same <p> element')

  // No second helper paragraph was introduced elsewhere for either platform.
  assert.equal((source.match(/These settings are applied to the generated/g) || []).length, 2)

  // QRadar does not get its own heading/helper text - it has no separate settings section.
  assert.equal(source.includes('QRadar Export Settings'), false)
})

test('Campaign Name and Default Category remain in the Defender export settings section, unmoved', () => {
  const source = readFileSync(controlPanelPath, 'utf8')

  const headingIndex = source.indexOf('analysis-options-heading-row')
  const campaignIndex = source.indexOf('htmlFor="campaignNameInput"')
  const categoryIndex = source.indexOf('htmlFor="defaultCategorySelect"')

  assert.notEqual(headingIndex, -1)
  assert.notEqual(campaignIndex, -1)
  assert.notEqual(categoryIndex, -1)
  assert.ok(headingIndex < campaignIndex, 'Campaign Name must render below the section heading')
  assert.ok(campaignIndex < categoryIndex, 'Default Category must render after Campaign Name, as before')

  // Behavior/state wiring for both fields is unchanged.
  assert.equal(source.includes('value={campaignName}'), true)
  assert.equal(source.includes('onChange={(event) => onCampaignNameChange(event.target.value)}'), true)
  assert.equal(source.includes('value={defaultCategory}'), true)
  assert.equal(source.includes('onValueChange={onDefaultCategoryChange}'), true)
  assert.equal(source.includes('options={DEFENDER_CATEGORY_OPTIONS}'), true)
})

test('Defender export reads the live Default Category selection, not a snapshot frozen at analysis time (regression)', () => {
  const source = readFileSync(appPath, 'utf8')

  const exportStart = source.indexOf('const handleDefenderExport')
  const exportEnd = source.indexOf('\n  }', source.indexOf('downloadDefenderCsv({', exportStart))
  assert.notEqual(exportStart, -1)
  const exportBody = source.slice(exportStart, exportEnd)

  // Category must be read from the live `defaultCategory` state (the same state the analyst's
  // Default Category dropdown writes to), not from `payload.defaultCategory` - the latter is a
  // snapshot captured once at analysis time via lastSuccessfulParsePayload and never refreshed
  // by a later Default Category change, which was the root cause of the stale-export bug.
  assert.equal(exportBody.includes('defaultCategory: normalizeDefaultCategory(defaultCategory)'), true)
  assert.equal(exportBody.includes('payload.defaultCategory'), false)
})

test('Defender export reads the live Campaign Name selection, not a snapshot frozen at analysis time (regression)', () => {
  const source = readFileSync(appPath, 'utf8')

  const exportStart = source.indexOf('const handleDefenderExport')
  const exportEnd = source.indexOf('\n  }', source.indexOf('downloadDefenderCsv({', exportStart))
  assert.notEqual(exportStart, -1)
  const exportBody = source.slice(exportStart, exportEnd)

  // Campaign Name must be read from the live `campaignName` state (the same state the analyst's
  // Campaign Name field writes to), not from `payload.campaignName` - the latter is a snapshot
  // captured once at analysis time and never refreshed by a later edit. Row-level file-provided
  // campaign names still take priority over this value - see buildDefenderCsv's own precedence,
  // covered by defenderCsv.test.js.
  assert.equal(exportBody.includes('campaignName: campaignName || null'), true)
  assert.equal(exportBody.includes('payload.campaignName'), false)

  // iocMetadata (which carries the row-level file-provided campaign names) must stay tied to the
  // actual analyzed payload, not swapped for some other live/current value - it must correspond
  // exactly to the indicators being exported.
  assert.equal(exportBody.includes('iocMetadata: payload.iocMetadata'), true)
})

test('Clear button is quiet at rest and strengthens on hover, focus, and active', () => {
  const cssSource = readFileSync(appStylesPath, 'utf8')

  assert.equal(cssSource.includes('border-color: rgba(248, 113, 113, 0.32);'), true)
  assert.equal(cssSource.includes('button.button-clear:hover:not(:disabled) {'), true)
  assert.equal(cssSource.includes('button.button-clear:focus-visible {'), true)
  assert.equal(cssSource.includes('button.button-clear:active:not(:disabled) {'), true)
})

test('Summary metric values use tabular numerals without a monospace redesign', () => {
  const cssSource = readFileSync(appStylesPath, 'utf8')
  const summaryValueRule = cssSource.slice(
    cssSource.indexOf('.summary-item strong {'),
    cssSource.indexOf('.summary-item strong {') + 150,
  )

  assert.equal(summaryValueRule.includes('font-variant-numeric: tabular-nums;'), true)
  assert.equal(summaryValueRule.includes('Cascadia Code'), false)
})

test('KQL grid prefers a balanced two-column layout with no awkward lone trailing card', () => {
  const cssSource = readFileSync(appStylesPath, 'utf8')

  assert.equal(cssSource.includes('grid-template-columns: repeat(auto-fit, minmax(430px, 1fr));'), true)
  assert.equal(cssSource.includes('.kql-grid > :last-child:nth-child(odd) {'), true)
})

test('small icon-only controls skip hover lift while large buttons keep it', () => {
  const cssSource = readFileSync(appStylesPath, 'utf8')
  const smallControlHoverRule = cssSource.slice(
    cssSource.indexOf('.group-copy-button:hover:not(:disabled)'),
    cssSource.indexOf('.group-copy-button:hover:not(:disabled)') + 300,
  )

  assert.equal(smallControlHoverRule.includes('.file-chip-remove:hover:not(:disabled)'), true)
  assert.equal(smallControlHoverRule.includes('.export-success-close:hover:not(:disabled)'), true)
  assert.equal(smallControlHoverRule.includes('.floating-export-back-to-top:hover:not(:disabled)'), true)
  assert.equal(smallControlHoverRule.includes('transform: none;'), true)

  const largeButtonHoverRule = cssSource.slice(
    cssSource.indexOf('button:hover:not(:disabled) {'),
    cssSource.indexOf('button:hover:not(:disabled) {') + 80,
  )
  assert.equal(largeButtonHoverRule.includes('transform: translateY(-1px);'), true)
})

test('floating export bar background is more opaque for legibility', () => {
  const cssSource = readFileSync(appStylesPath, 'utf8')

  assert.equal(cssSource.includes('background: rgba(8, 17, 31, 0.9);'), true)
  assert.equal(cssSource.includes('background: linear-gradient(180deg, rgba(6, 17, 30, 0.94) 0%, rgba(5, 12, 22, 0.92) 100%);'), true)
})

test('selection states use the blue interaction accent instead of teal', () => {
  const cssSource = readFileSync(appStylesPath, 'utf8')

  assert.equal(cssSource.includes("background: rgba(45, 212, 191, 0.18);\n  color: #ecfffb;"), false)
  assert.equal(cssSource.includes('.mode-toggle-button.active {\n  border-color: rgba(45, 212, 191'), false)
})

test('Infrastructure Guard warning renders only for flagged IPs and stays hidden by default', () => {
  const source = readFileSync(indicatorResultsPath, 'utf8')

  assert.equal(source.includes("import { findFlaggedIndicatorGroupLabel, getInfrastructureAssessment, shouldShowInfrastructureWarning } from '../services/infrastructureGuard.js'"), true)
  assert.equal(source.includes('infrastructure = {}'), true)
  assert.equal(source.includes('const assessment = getInfrastructureAssessment(ioc, infrastructure)'), true)
  assert.equal(source.includes('const showWarning = shouldShowInfrastructureWarning(assessment)'), true)
  assert.equal(source.includes('Shared Infrastructure'), true)
  assert.equal(source.includes('className="infrastructure-warning-toggle"'), true)
  assert.equal(source.includes('const [expandedInfrastructureKeys, setExpandedInfrastructureKeys] = useState({})'), true)
  assert.equal(source.includes('const isDetailsOpen = showWarning && Boolean(expandedInfrastructureKeys[itemKey])'), true)
})

test('Infrastructure details expose provider, service, reason, and source only when opened', () => {
  const source = readFileSync(indicatorResultsPath, 'utf8')

  assert.equal(source.includes('className="infrastructure-details"'), true)
  assert.equal(source.includes('{isDetailsOpen && ('), true)
  assert.equal(source.includes('<strong>Provider:</strong>'), true)
  assert.equal(source.includes('<strong>Service:</strong>'), true)
  assert.equal(source.includes('<strong>Blocking assessment:</strong>'), true)
  assert.equal(source.includes('<strong>Reason:</strong>'), true)
  assert.equal(source.includes('<strong>Matched prefix:</strong>'), true)
  assert.equal(source.includes('<strong>Source:</strong>'), true)
})

test('App wires the infrastructure map from the parse response into IndicatorResults', () => {
  const source = readFileSync(appPath, 'utf8')

  assert.equal(source.includes('infrastructure={parseResult.infrastructure}'), true)
})

test('Infrastructure Guard data never leaks into copy payloads or existing indicator grouping', () => {
  const presentationSource = readFileSync(indicatorPresentationPath, 'utf8')

  assert.equal(presentationSource.includes('infrastructure'), false)
  assert.equal(presentationSource.includes('buildSelectedIndicatorCopyPayload'), true)
  assert.equal(presentationSource.includes('groupDetectedIndicatorsByType'), true)
})

test('display toggle is renamed to Show Defanged and no longer exposes Show Original', () => {
  const source = readFileSync(indicatorResultsPath, 'utf8')

  assert.equal(source.includes('Show Defanged'), true)
  assert.equal(source.includes('Show Original'), false)
  assert.equal(source.includes('INDICATOR_DISPLAY_MODE.DEFANGED'), true)
  assert.equal(source.includes('INDICATOR_DISPLAY_MODE.ORIGINAL'), false)
})

test('indicatorPresentation exposes a DEFANGED mode backed by a deterministic defang function, not ORIGINAL passthrough', () => {
  const source = readFileSync(indicatorPresentationPath, 'utf8')

  assert.equal(source.includes("DEFANGED: 'defanged'"), true)
  assert.equal(source.includes("ORIGINAL: 'original'"), false)
  assert.equal(source.includes("import { defangValue } from './defang.js'"), true)
  assert.equal(source.includes('defangValue(ioc?.refanged_value || ioc?.original_value'), true)
})

test('Infrastructure warning banner has no dismiss control and exposes count and review affordances', () => {
  const source = readFileSync(infrastructureWarningBannerPath, 'utf8')

  assert.equal(source.includes('Shared infrastructure detected'), true)
  assert.equal(source.includes('excluded from blocking exports by default'), true)
  assert.equal(source.includes('className="infrastructure-warning-banner-action"'), true)
  assert.equal(source.includes('Review flagged IPs'), true)
  assert.equal(source.includes('if (!count) {'), true)
  assert.equal(source.includes('return null'), true)
  assert.equal(source.includes('onDismiss'), false)
  assert.equal(source.includes('Dismiss'), false)
  assert.equal(source.includes('infrastructure-warning-banner-close'), false)
})

test('App derives the excluded-by-default banner count from not_recommended only and resets overrides on Clear', () => {
  const source = readFileSync(appPath, 'utf8')

  assert.equal(source.includes("assessment?.blocking_assessment === 'not_recommended'"), true)
  assert.equal(source.includes('<InfrastructureWarningBanner'), true)
  assert.equal(source.includes('onReview={handleReviewFlaggedInfrastructure}'), true)
  assert.equal(source.includes('overriddenCount={overriddenIncludedCount}'), true)
  assert.equal(source.includes('onRegisterScrollToFlaggedInfrastructure={(fn) => {'), true)
  assert.equal(source.includes('setBlockingOverrides({})'), true)
  assert.equal(source.includes('onDismiss'), false)
  assert.equal(source.includes('dismissedInfrastructureWarningSignature'), false)
})

test('Infrastructure warning banner renders before Detection Summary so it is the first thing an analyst sees', () => {
  const source = readFileSync(appPath, 'utf8')

  const bannerIndex = source.indexOf('<InfrastructureWarningBanner')
  const summaryIndex = source.indexOf('<SummaryCards')

  assert.notEqual(bannerIndex, -1)
  assert.notEqual(summaryIndex, -1)
  assert.ok(bannerIndex < summaryIndex, 'InfrastructureWarningBanner must render before SummaryCards')
})

test('Infrastructure warning banner has no way to be dismissed while flagged results exist', () => {
  const appSource = readFileSync(appPath, 'utf8')

  // Visibility depends only on flaggedInfrastructureCount/isProcessingInputs, never on a dismiss flag.
  assert.equal(appSource.includes('const showInfrastructureWarningBanner = flaggedInfrastructureCount > 0 && !isProcessingInputs'), true)
})

test('Blocking Decision Layer is a separate frontend service reused by App for exports, not duplicated per exporter', () => {
  const decisionSource = readFileSync(blockingDecisionPath, 'utf8')
  const appSource = readFileSync(appPath, 'utf8')
  const defenderCsvSource = readFileSync(defenderCsvPath, 'utf8')
  const crowdstrikeExportSource = readFileSync(crowdstrikeBlockingExportPath, 'utf8')
  const qradarExportSource = readFileSync(qradarExportPath, 'utf8')

  assert.equal(decisionSource.includes("import { getIndicatorKey } from './accumulation.js'"), true)
  assert.equal(decisionSource.includes('export function filterIndicatorsForBlockingExport'), true)
  assert.equal(decisionSource.includes('export function resolveBlockingInclusion'), true)

  assert.equal(appSource.includes('filterIndicatorsForBlockingExport('), true)
  assert.equal(appSource.includes('indicators: blockingEligibleIndicators,'), true)
  assert.equal(appSource.includes('exportCrowdStrikeBlockingCsv(blockingEligibleIndicators,'), true)
  assert.equal(appSource.includes('exportQradarCsv(blockingEligibleIndicators,'), true)

  // Exporters remain unaware of Infrastructure Guard entirely.
  assert.equal(defenderCsvSource.includes('infrastructure'), false)
  assert.equal(crowdstrikeExportSource.includes('infrastructure'), false)
  assert.equal(qradarExportSource.includes('infrastructure'), false)
})

test('Include Anyway override control renders in the infrastructure details panel and is wired through App', () => {
  const indicatorResultsSource = readFileSync(indicatorResultsPath, 'utf8')
  const appSource = readFileSync(appPath, 'utf8')

  assert.equal(indicatorResultsSource.includes('Include anyway in blocking exports'), true)
  assert.equal(indicatorResultsSource.includes('Overrides the Infrastructure Guard recommendation for this IOC.'), true)
  assert.equal(indicatorResultsSource.includes("type=\"checkbox\""), true)
  assert.equal(indicatorResultsSource.includes('Excluded from blocking exports'), true)
  assert.equal(indicatorResultsSource.includes('onToggleBlockingOverride'), true)

  assert.equal(appSource.includes('onToggleBlockingOverride={handleToggleBlockingOverride}'), true)
  assert.equal(appSource.includes('blockingOverrides={blockingOverrides}'), true)
})

test('Review flagged IPs navigation decouples group expansion from scrolling using a pending target, not a hardcoded delay', () => {
  const source = readFileSync(indicatorResultsPath, 'utf8')

  // Expansion and the scroll target are set together, but the scroll itself is not.
  assert.equal(source.includes('const [pendingScrollGroupLabel, setPendingScrollGroupLabel] = useState(null)'), true)
  assert.equal(source.includes('setPendingScrollGroupLabel(flaggedGroupLabel)'), true)

  // The scroll runs in a separate effect keyed on the pending target, after React commits the expand.
  assert.equal(source.includes("}, [pendingScrollGroupLabel])"), true)
  assert.equal(source.includes('window.requestAnimationFrame(() => {'), true)
  assert.equal(source.includes('setPendingScrollGroupLabel(null)'), true)

  // No arbitrary timing fixes in the scroll-to-flagged-infrastructure flow specifically.
  const scrollEffectStart = source.indexOf('const scrollToFlaggedInfrastructure = useCallback')
  const scrollEffectEnd = source.indexOf("}, [pendingScrollGroupLabel])")
  const scrollFlowSource = source.slice(scrollEffectStart, scrollEffectEnd)
  assert.notEqual(scrollEffectStart, -1)
  assert.equal(scrollFlowSource.includes('setTimeout'), false)

  // The group-finding decision itself is a pure, separately-tested helper (not inlined).
  assert.equal(source.includes('findFlaggedIndicatorGroupLabel(groupedIndicators, infrastructure)'), true)
})

test('findFlaggedIndicatorGroupLabel is a pure helper reused by the scroll-to-flagged-infrastructure flow', () => {
  const guardSource = readFileSync(infrastructureGuardPath, 'utf8')

  assert.equal(guardSource.includes('export function findFlaggedIndicatorGroupLabel(groupedIndicators, infrastructure) {'), true)
})

test('Detection Summary and KQL/query generation are not affected by blocking-export filtering', () => {
  const appSource = readFileSync(appPath, 'utf8')

  assert.equal(appSource.includes('summary={parseResult.summary}'), true)
  assert.equal(appSource.includes('queries={parseResult.kqlQueries}'), true)
  // IndicatorResults (Detected Indicators + copy) still receives the full, unfiltered indicator list.
  assert.equal(appSource.includes('indicators={parseResult.indicators}'), true)
})

test('Backend status banner renders a Refresh page action only for the unavailable state', () => {
  const source = readFileSync(appPath, 'utf8')

  const backendHealthImportBlock = source.slice(source.indexOf('} from \'./services/backendHealth.js\'') - 400, source.indexOf('} from \'./services/backendHealth.js\''))
  assert.equal(backendHealthImportBlock.includes('shouldShowBackendRefreshAction'), true)
  assert.equal(source.includes('const showBackendRefreshAction = shouldShowBackendRefreshAction(backendConnectionState)'), true)
  assert.equal(source.includes('{showBackendRefreshAction && ('), true)
  assert.equal(source.includes('className="backend-status-refresh-button"'), true)
  assert.equal(source.includes('Refresh page'), true)

  // The action lives inside the existing backend-status section, not a second banner/component.
  const sectionStart = source.indexOf('className={`card backend-status backend-status-${backendStatusContent.tone}`}')
  const sectionEnd = source.indexOf('</section>', sectionStart)
  const refreshButtonIndex = source.indexOf('backend-status-refresh-button')
  assert.notEqual(sectionStart, -1)
  assert.notEqual(sectionEnd, -1)
  assert.ok(refreshButtonIndex > sectionStart && refreshButtonIndex < sectionEnd, 'Refresh action must render inside the existing backend-status section')
})

test('Refresh page explicitly reloads the current page and is never triggered automatically', () => {
  const source = readFileSync(appPath, 'utf8')

  assert.equal(source.includes('onClick={() => window.location.reload()}'), true)

  // No effect/timer anywhere in the file calls reload on its own - it only happens from the button click.
  const reloadOccurrences = (source.match(/window\.location\.reload\(\)/g) || []).length
  assert.equal(reloadOccurrences, 1)
  assert.equal(source.includes('useEffect(() => {\n    window.location.reload()'), false)
})

test('Lookback control is removed from the Control Panel export settings section', () => {
  const source = readFileSync(controlPanelPath, 'utf8')

  assert.equal(source.includes('lookbackSelect'), false)
  assert.equal(source.includes('lookbackDays'), false)
  assert.equal(source.includes('onLookbackChange'), false)
  assert.equal(source.includes('lookbackRefreshing'), false)
  assert.equal(source.includes('>Lookback<'), false)
})

test('Lookback control renders once, inside a Sweep Queries section, directly above the generated queries', () => {
  const source = readFileSync(appPath, 'utf8')

  assert.equal((source.match(/id="lookbackSelect"/g) || []).length, 1)
  assert.equal((source.match(/const \[lookbackDays, setLookbackDays\] = useState/g) || []).length, 1)
  assert.equal(source.includes('className="card defender-lookback-panel"'), true)
  assert.equal(source.includes('<h2>Sweep Queries</h2>'), true)
  assert.equal(source.includes('<label className="field-label" htmlFor="lookbackSelect">Lookback</label>'), true)

  const sweepQueriesHeadingIndex = source.indexOf('<h2>Sweep Queries</h2>')
  const lookbackIndex = source.indexOf('id="lookbackSelect"')
  const kqlIndex = source.indexOf('queries={parseResult.kqlQueries}')
  const crowdStrikeBranchIndex = source.indexOf(') : (', lookbackIndex)

  assert.notEqual(sweepQueriesHeadingIndex, -1)
  assert.notEqual(lookbackIndex, -1)
  assert.notEqual(kqlIndex, -1)
  // The heading and control sit together, immediately above the sweep queries, inside the Defender branch only.
  assert.ok(sweepQueriesHeadingIndex < lookbackIndex, 'Sweep Queries heading must render above the Lookback control')
  assert.ok(lookbackIndex < kqlIndex, 'Lookback control must render before the Defender sweep queries')
  assert.ok(kqlIndex < crowdStrikeBranchIndex, 'Lookback control and sweep queries must stay inside the Defender branch')
})

test('Sweep Queries section (including Lookback) is entirely conditional on a successful parseResult, not merely on !isProcessingInputs', () => {
  const source = readFileSync(appPath, 'utf8')

  const defenderTernaryIndex = source.indexOf('{displayedWorkflowPresentation.isDefender ? (')
  assert.notEqual(defenderTernaryIndex, -1)

  // Immediately after the Defender branch opens, the whole fragment is gated on parseResult -
  // mirroring the same "parseResult && (" pattern already used for the CrowdStrike branch.
  const afterTernaryOpen = source.slice(defenderTernaryIndex, defenderTernaryIndex + 200)
  assert.equal(/isDefender \? \(\r?\n\s*parseResult && \(/.test(afterTernaryOpen), true)

  const lookbackIndex = source.indexOf('id="lookbackSelect"')
  const sweepQueriesHeadingIndex = source.indexOf('<h2>Sweep Queries</h2>')
  const crowdStrikeBranchIndex = source.indexOf(') : (', lookbackIndex)

  assert.notEqual(lookbackIndex, -1)
  assert.notEqual(sweepQueriesHeadingIndex, -1)
  // Both the heading and the Lookback control sit strictly after the Defender ternary opens
  // and strictly before the CrowdStrike branch - i.e. entirely inside the gated fragment.
  assert.ok(defenderTernaryIndex < sweepQueriesHeadingIndex)
  assert.ok(sweepQueriesHeadingIndex < lookbackIndex)
  assert.ok(lookbackIndex < crowdStrikeBranchIndex)

  // No separate, ungated "Sweep Queries wrapper" exists any more - there is exactly one
  // Defender ternary branch, and it alone controls the whole section's visibility.
  assert.equal((source.match(/<h2>Sweep Queries<\/h2>/g) || []).length, 1)
})

test('Merely entering IOC text does not reveal Sweep Queries - only a successful parseResult does', () => {
  const source = readFileSync(appPath, 'utf8')

  // parseResult is only ever set from a successful parse/upload/remove-file response, never
  // from the raw textarea value - so typing alone can never satisfy the new gate.
  assert.equal(source.includes('setParseResult(nextResult)'), true)
  assert.equal(source.includes('setRawText(event.target.value)') || source.includes('onRawTextChange={setRawText}'), true)
  assert.equal(source.includes('setParseResult(rawText)'), false)
})

test('Sweep Queries becomes visible after a successful analysis and disappears again after Clear', () => {
  const source = readFileSync(appPath, 'utf8')

  // The same parseResult state that gates Sweep Queries is what Clear resets to null - so
  // Clear causes the section to disappear through the existing reset path, not a new one.
  const handleClearStart = source.indexOf('const handleClear = () => {')
  const handleClearEnd = source.indexOf('const handleRemoveQueuedFile')
  const handleClearBody = source.slice(handleClearStart, handleClearEnd)
  assert.equal(handleClearBody.includes('setParseResult(null)'), true)

  // No duplicate "has analyzed" flag was introduced - the Defender branch reuses parseResult.
  assert.equal(source.includes('hasAnalyzed'), false)
  assert.equal(source.includes('hasAnalyzedOnce'), false)
})

test('Sweep Queries stays hidden while the initial analysis is processing (existing !isProcessingInputs gate still applies)', () => {
  const source = readFileSync(appPath, 'utf8')

  const outerGateIndex = source.indexOf('{!isProcessingInputs && (')
  const defenderTernaryIndex = source.indexOf('{displayedWorkflowPresentation.isDefender ? (', outerGateIndex)
  assert.notEqual(outerGateIndex, -1)
  assert.notEqual(defenderTernaryIndex, -1)
  assert.ok(outerGateIndex < defenderTernaryIndex, 'the Defender branch must still be nested inside the existing !isProcessingInputs wrapper')
})

test('Sweep Queries shows a quiet empty state after analysis when no queries were generated, not a large empty card', () => {
  const source = readFileSync(appPath, 'utf8')
  const cssSource = readFileSync(appStylesPath, 'utf8')

  assert.equal(source.includes('const hasVisibleKqlCards = getVisibleKqlCards(parseResult?.kqlQueries).length > 0'), true)
  assert.equal(source.includes('{hasVisibleKqlCards ? ('), true)
  assert.equal(source.includes('<KqlCards queries={parseResult.kqlQueries} />'), true)
  assert.equal(source.includes('className="muted defender-sweep-queries-empty-state"'), true)
  assert.equal(source.includes('Analyze IOCs to generate Defender sweep queries.'), true)

  // Quiet single line, not a card/section of its own.
  assert.equal(source.includes('<section className="card defender-sweep-queries-empty-state"'), false)
  assert.equal(cssSource.includes('.defender-sweep-queries-empty-state {'), true)
})

test('Lookback carries a compact, visually secondary helper note explaining its scope', () => {
  const source = readFileSync(appPath, 'utf8')

  assert.equal(source.includes('className="muted defender-lookback-note"'), true)
  assert.equal(
    source.includes('Determines how far back Microsoft Defender searches for activity related to'),
    true,
  )
  assert.equal(
    source.includes('the detected indicators. This setting affects the generated sweep queries only.'),
    true,
  )

  const cssSource = readFileSync(appStylesPath, 'utf8')
  assert.equal(cssSource.includes('.defender-lookback-note {'), true)
})

test('Changing Lookback still reuses the existing state and regenerates Defender sweep queries', () => {
  const source = readFileSync(appPath, 'utf8')

  assert.equal(source.includes('onValueChange={(nextValue) => handleLookbackChange(Number(nextValue))}'), true)
  assert.equal(source.includes('const handleLookbackChange = async (nextLookbackDays) => {'), true)
  assert.equal(source.includes('setLookbackDays(normalizedLookbackDays)'), true)
  assert.equal(source.includes('buildLookbackRefreshPayload(lastSuccessfulParsePayload, normalizedLookbackDays)'), true)
  assert.equal(source.includes('applyLookbackRefreshResult(lastSuccessfulParseResult, refreshedData)'), true)
  assert.equal(source.includes('setParseResult(nextParseResult)'), true)
})

test('Selecting Lookback before analysis updates the same state the first Analyze request sends', () => {
  const source = readFileSync(appPath, 'utf8')

  // setLookbackDays runs unconditionally, before the refresh-eligibility check that requires
  // an existing parse result - so it always takes effect, whether or not analysis has run yet.
  const handlerStart = source.indexOf('const handleLookbackChange = async (nextLookbackDays) => {')
  const eligibilityCheckIndex = source.indexOf('shouldAttemptLookbackRefresh(', handlerStart)
  const setLookbackDaysIndex = source.indexOf('setLookbackDays(normalizedLookbackDays)', handlerStart)

  assert.notEqual(handlerStart, -1)
  assert.notEqual(eligibilityCheckIndex, -1)
  assert.notEqual(setLookbackDaysIndex, -1)
  assert.ok(setLookbackDaysIndex < eligibilityCheckIndex, 'lookbackDays state must update before the refresh-eligibility gate, so a pre-analysis change is never dropped')

  // The same lookbackDays state closure is what the first Analyze submission sends.
  assert.equal(source.includes('const buildCombinedPayload = useCallback(({ nextManualRawText, nextQueuedFiles }) => {'), true)
  assert.equal(source.includes('rawText: combinedRawText,'), true)
  assert.equal(source.includes('lookbackDays,'), true)
  assert.equal(source.includes('}, [lookbackDays, campaignName, defaultCategory])'), true)
})

test('The default Lookback value is preserved (30 days, not 90)', () => {
  const source = readFileSync(appPath, 'utf8')
  const lookbackRefreshSource = readFileSync(resolve(process.cwd(), 'src/services/lookbackRefresh.js'), 'utf8')

  assert.equal(source.includes("const [lookbackDays, setLookbackDays] = useState(DEFAULT_LOOKBACK_DAYS)"), true)
  assert.equal(lookbackRefreshSource.includes('export const DEFAULT_LOOKBACK_DAYS = 30'), true)
})

test('Defender CSV export stays completely unaffected by Lookback', () => {
  const defenderCsvSource = readFileSync(defenderCsvPath, 'utf8').toLowerCase()

  assert.equal(defenderCsvSource.includes('lookback'), false)
})

test('Lookback control is not introduced into the CrowdStrike workflow', () => {
  const source = readFileSync(appPath, 'utf8')

  const crowdStrikeBranchIndex = source.indexOf(') : (', source.indexOf('id="lookbackSelect"'))
  const crowdStrikeSectionEnd = source.indexOf('{showAnalystPlaybook', crowdStrikeBranchIndex)
  const crowdStrikeSection = source.slice(crowdStrikeBranchIndex, crowdStrikeSectionEnd)

  assert.equal(crowdStrikeSection.includes('lookbackSelect'), false)
})

test('CrowdStrike branch never renders the Defender Sweep Queries heading/section', () => {
  const source = readFileSync(appPath, 'utf8')

  const crowdStrikeBranchIndex = source.indexOf(') : (', source.indexOf('id="lookbackSelect"'))
  const crowdStrikeSectionEnd = source.indexOf('{showAnalystPlaybook', crowdStrikeBranchIndex)
  const crowdStrikeSection = source.slice(crowdStrikeBranchIndex, crowdStrikeSectionEnd)

  assert.equal(crowdStrikeSection.includes('Sweep Queries'), false)
  assert.equal(crowdStrikeSection.includes('defender-lookback-panel'), false)
  assert.equal(crowdStrikeSection.includes('CrowdStrikeResults'), true)
})

test('Lookback state, default value, and regeneration logic are unaffected by the visibility gate', () => {
  const source = readFileSync(appPath, 'utf8')

  // handleLookbackChange and its wiring are untouched - only the surrounding JSX gate changed.
  assert.equal(source.includes('const handleLookbackChange = async (nextLookbackDays) => {'), true)
  assert.equal(source.includes('onValueChange={(nextValue) => handleLookbackChange(Number(nextValue))}'), true)
  assert.equal(source.includes("const [lookbackDays, setLookbackDays] = useState(DEFAULT_LOOKBACK_DAYS)"), true)
  assert.equal(source.includes('disabled={isProcessingInputs || isLookbackRefreshing}'), true)
})

test('Escape key: editable targets (input, textarea, contenteditable) are excluded from the global Clear shortcut', () => {
  const source = readFileSync(appPath, 'utf8')

  const escapeBlockStart = source.indexOf("if (event.key === 'Escape') {")
  const nextShortcutIndex = source.indexOf('if (event.ctrlKey && event.shiftKey', escapeBlockStart)
  assert.notEqual(escapeBlockStart, -1)
  assert.notEqual(nextShortcutIndex, -1)
  const escapeBlock = source.slice(escapeBlockStart, nextShortcutIndex)

  // 1 & 2: INPUT and TEXTAREA targets are recognized as editable and excluded from Clear.
  assert.equal(escapeBlock.includes("targetTagName === 'INPUT'"), true)
  assert.equal(escapeBlock.includes("targetTagName === 'TEXTAREA'"), true)
  // Also covers other genuinely editable targets (e.g. contenteditable) without overengineering.
  assert.equal(escapeBlock.includes('event.target?.isContentEditable'), true)

  // 3: the guard only returns - it never forces a blur, leaving native/editor Escape handling alone.
  assert.equal(escapeBlock.includes('.blur()'), false)

  const guardDeclarationIndex = escapeBlock.indexOf('const isEditableTarget =')
  const guardBranchIndex = escapeBlock.indexOf('if (isEditableTarget) {')
  const clearIndex = escapeBlock.indexOf('handleClear()')
  assert.notEqual(guardDeclarationIndex, -1)
  assert.notEqual(guardBranchIndex, -1)
  assert.notEqual(clearIndex, -1)
  assert.ok(guardBranchIndex < clearIndex, 'the editable-target guard must be checked before Clear can run')

  // The guard branch is a bare early return - no preventDefault, no side effects - for editable targets.
  const guardBranchEnd = escapeBlock.indexOf('}', guardBranchIndex)
  const guardBranchBody = escapeBlock.slice(guardBranchIndex, guardBranchEnd)
  assert.equal(guardBranchBody.includes('preventDefault'), false)
  assert.equal(guardBranchBody.replace(/\s+/g, ' ').includes('if (isEditableTarget) { return'), true)

  // event.preventDefault() must not execute before the editable-target guard is evaluated - it only
  // runs afterward, on the non-editable path that leads into Clear (test below covers that path).
  const preventDefaultBeforeClearIndex = escapeBlock.lastIndexOf('event.preventDefault()', clearIndex)
  assert.notEqual(preventDefaultBeforeClearIndex, -1)
  assert.ok(
    guardDeclarationIndex < preventDefaultBeforeClearIndex,
    'event.preventDefault() must not run before the editable-target guard is evaluated',
  )
})

test('Escape key: a non-editable target still invokes Clear via preventDefault + handleClear', () => {
  const source = readFileSync(appPath, 'utf8')

  const escapeBlockStart = source.indexOf("if (event.key === 'Escape') {")
  const nextShortcutIndex = source.indexOf('if (event.ctrlKey && event.shiftKey', escapeBlockStart)
  const escapeBlock = source.slice(escapeBlockStart, nextShortcutIndex)

  const clearIndex = escapeBlock.indexOf('handleClear()')
  const preventDefaultBeforeClearIndex = escapeBlock.lastIndexOf('event.preventDefault()', clearIndex)
  assert.notEqual(clearIndex, -1)
  assert.notEqual(preventDefaultBeforeClearIndex, -1)

  // Nothing but the preventDefault() call itself sits between it and handleClear() - the
  // non-editable path is unconditional once the editable-target guard has been passed.
  const clearPath = escapeBlock
    .slice(preventDefaultBeforeClearIndex, clearIndex + 'handleClear()'.length)
    .replace(/\s+/g, ' ')
    .trim()
  assert.equal(clearPath, 'event.preventDefault() handleClear()')
})

test('Escape key: About dialog close behavior is unchanged and takes priority over the editable-target guard', () => {
  const source = readFileSync(appPath, 'utf8')

  const escapeBlockStart = source.indexOf("if (event.key === 'Escape') {")
  const nextShortcutIndex = source.indexOf('if (event.ctrlKey && event.shiftKey', escapeBlockStart)
  const escapeBlock = source.slice(escapeBlockStart, nextShortcutIndex)

  const aboutOpenIndex = escapeBlock.indexOf('if (aboutOpen) {')
  const aboutBranchEnd = escapeBlock.indexOf('return', aboutOpenIndex)
  assert.notEqual(aboutOpenIndex, -1)
  assert.notEqual(aboutBranchEnd, -1)

  const aboutBranchBody = escapeBlock.slice(aboutOpenIndex, aboutBranchEnd)
  assert.equal(aboutBranchBody.includes('event.preventDefault()'), true)
  assert.equal(aboutBranchBody.includes('setAboutOpen(false)'), true)
  assert.equal(aboutBranchBody.includes('handleClear()'), false)

  const guardDeclarationIndex = escapeBlock.indexOf('const isEditableTarget =')
  assert.notEqual(guardDeclarationIndex, -1)
  assert.ok(aboutBranchEnd < guardDeclarationIndex, 'About-open handling must be checked, and return, before the editable-target guard')
})

test('Workflow selector accessibility: toggle-button group with aria-pressed, no tablist role', () => {
  const source = readFileSync(controlPanelPath, 'utf8')

  assert.equal(source.includes('className="workflow-selector" role="group" aria-label="Workflow selector"'), true)
  assert.equal(source.includes('role="tablist"'), false)
  assert.equal(source.includes('aria-pressed={workflowMode === WORKFLOW_MODE.DEFENDER}'), true)
  assert.equal(source.includes('aria-pressed={workflowMode === WORKFLOW_MODE.CROWDSTRIKE}'), true)
})

// ==================================================
// Expiration UI wiring
// ==================================================

test('Expiration control appears inside Defender Export Settings, gated the same way as Campaign Name/Default Category', () => {
  const source = readFileSync(controlPanelPath, 'utf8')

  const defaultCategoryIndex = source.indexOf('htmlFor="defaultCategorySelect"')
  const defenderExpirationLabelIndex = source.indexOf('htmlFor="defenderExpirationMode"')
  const defenderExpirationGateIndex = source.lastIndexOf('{showDefenderControls && (', defenderExpirationLabelIndex)
  // The button-row's CrowdStrike/QRadar export buttons also use "{!showDefenderControls && (" -
  // search for the CrowdStrike Export Settings branch specifically, after the shared heading.
  const headingRowIndex = source.indexOf('analysis-options-heading-row')
  const crowdStrikeBranchIndex = source.indexOf('{!showDefenderControls && (', headingRowIndex)

  assert.notEqual(defaultCategoryIndex, -1)
  assert.notEqual(defenderExpirationLabelIndex, -1)
  assert.notEqual(defenderExpirationGateIndex, -1)
  assert.ok(defaultCategoryIndex < defenderExpirationLabelIndex, 'Expiration must render after Default Category')
  assert.ok(defenderExpirationLabelIndex < crowdStrikeBranchIndex, 'Defender Expiration must stay inside the Defender-only branch')
  assert.equal(source.includes('<label className="field-label setting-row-label" htmlFor="defenderExpirationMode">Expiration</label>'), true)
})

test('Expiration control appears inside CrowdStrike Export Settings, alongside Severity/Description', () => {
  const source = readFileSync(controlPanelPath, 'utf8')

  const crowdStrikeBranchIndex = source.indexOf('{!showDefenderControls && (')
  const descriptionIndex = source.indexOf('htmlFor="crowdstrikeDescription"')
  const crowdStrikeExpirationLabelIndex = source.indexOf('htmlFor="crowdstrikeExpirationMode"')
  const domainToggleIndex = source.indexOf('htmlFor="crowdstrikeDomainExportToggle"')

  assert.notEqual(crowdStrikeBranchIndex, -1)
  assert.notEqual(crowdStrikeExpirationLabelIndex, -1)
  assert.ok(crowdStrikeBranchIndex < crowdStrikeExpirationLabelIndex, 'Expiration must be inside the CrowdStrike-only branch')
  assert.ok(crowdStrikeExpirationLabelIndex < descriptionIndex, 'Expiration must render before Description (new order)')
  assert.ok(descriptionIndex < domainToggleIndex, 'Description must render before the domain-export toggle')
  assert.equal(source.includes('<label className="field-label setting-row-label" htmlFor="crowdstrikeExpirationMode">Expiration</label>'), true)
})

test('CrowdStrike control order is exactly Severity -> Expiration -> Description', () => {
  const source = readFileSync(controlPanelPath, 'utf8')

  const severityIndex = source.indexOf('htmlFor="crowdstrikeSeverity"')
  const expirationIndex = source.indexOf('htmlFor="crowdstrikeExpirationMode"')
  const descriptionIndex = source.indexOf('htmlFor="crowdstrikeDescription"')

  assert.notEqual(severityIndex, -1)
  assert.notEqual(expirationIndex, -1)
  assert.notEqual(descriptionIndex, -1)
  assert.ok(severityIndex < expirationIndex, 'Severity must render before Expiration')
  assert.ok(expirationIndex < descriptionIndex, 'Expiration must render before Description')
})

test('Defender control order is unchanged: Campaign Name -> Default Category -> Expiration', () => {
  const source = readFileSync(controlPanelPath, 'utf8')

  const campaignIndex = source.indexOf('htmlFor="campaignNameInput"')
  const categoryIndex = source.indexOf('htmlFor="defaultCategorySelect"')
  const expirationIndex = source.indexOf('htmlFor="defenderExpirationMode"')

  assert.notEqual(campaignIndex, -1)
  assert.notEqual(categoryIndex, -1)
  assert.notEqual(expirationIndex, -1)
  assert.ok(campaignIndex < categoryIndex, 'Campaign Name must render before Default Category')
  assert.ok(categoryIndex < expirationIndex, 'Default Category must render before Expiration')
})

test('CrowdStrike Description state, default value, and change handler are unaffected by the reorder', () => {
  const source = readFileSync(controlPanelPath, 'utf8')

  assert.equal(source.includes('value={crowdStrikeDescription}'), true)
  assert.equal(source.includes('onChange={(event) => onCrowdStrikeDescriptionChange(event.target.value)}'), true)
  assert.equal(source.includes('placeholder="Optional description applied to every exported row"'), true)
  assert.equal(source.includes('id="crowdstrikeDescription"'), true)
  assert.equal(source.includes('className="ioc-textarea crowdstrike-description"'), true)
})

test('CrowdStrike Description width is reduced via a scoped max-width, not a shared/global rule', () => {
  const cssSource = readFileSync(appStylesPath, 'utf8')

  const ruleStart = cssSource.indexOf('.crowdstrike-description {')
  assert.notEqual(ruleStart, -1)
  const ruleEnd = cssSource.indexOf('}', ruleStart)
  const rule = cssSource.slice(ruleStart, ruleEnd)

  assert.equal(rule.includes('max-width:'), true)
  assert.equal(/max-width:\s*480px/.test(rule), true)

  // The rule is scoped to exactly one class selector - no comma-separated selector list that
  // would also narrow other textareas (e.g. the main IOC intake textarea).
  const selectorLine = cssSource.slice(cssSource.lastIndexOf('\n', ruleStart) , ruleStart)
  assert.equal(selectorLine.includes(','), false)
})

test('Unrelated textareas (IOC intake, CrowdStrike description base class) keep their existing width behavior', () => {
  const cssSource = readFileSync(appStylesPath, 'utf8')

  // .ioc-textarea (the shared base class, used by the main intake textarea) still has no
  // max-width constraint of its own - only the more specific .crowdstrike-description does.
  const iocTextareaRuleStart = cssSource.indexOf('.ioc-textarea {')
  const iocTextareaRuleEnd = cssSource.indexOf('}', iocTextareaRuleStart)
  const iocTextareaRule = cssSource.slice(iocTextareaRuleStart, iocTextareaRuleEnd)
  assert.equal(iocTextareaRule.includes('max-width'), false)
  assert.equal(iocTextareaRule.includes('width: 100%'), true)
})

test('Expiration does not appear inside Defender Sweep Queries', () => {
  const source = readFileSync(appPath, 'utf8')

  const sweepQueriesHeadingIndex = source.indexOf('<h2>Sweep Queries</h2>')
  const kqlCardsIndex = source.indexOf('<KqlCards queries={parseResult.kqlQueries} />')
  assert.notEqual(sweepQueriesHeadingIndex, -1)
  assert.notEqual(kqlCardsIndex, -1)

  const sweepQueriesSection = source.slice(sweepQueriesHeadingIndex, kqlCardsIndex)
  assert.equal(/expiration/i.test(sweepQueriesSection), false)
})

test('Expiration does not appear as a QRadar setting - QRadar export/schema are untouched', () => {
  const qradarSource = readFileSync(qradarExportPath, 'utf8')
  const appSource = readFileSync(appPath, 'utf8')

  assert.equal(/expiration/i.test(qradarSource), false)

  // exportQradarCsv is never called with an expiration argument.
  const qradarCallIndex = appSource.indexOf('exportQradarCsv(blockingEligibleIndicators,')
  const qradarCallEnd = appSource.indexOf(')', qradarCallIndex)
  assert.notEqual(qradarCallIndex, -1)
  assert.equal(appSource.slice(qradarCallIndex, qradarCallEnd).includes('expiration'), false)

  // QRadar's disabled/title computation is not gated on either expiration validity flag.
  assert.equal(appSource.includes('const qradarExportDisabled = isDefenderExporting || qradarEligibleCount === 0'), true)
})

test('Expiration is a single shared state: one mode slot and one date slot, owned by useExpirationPolicy', () => {
  const hookSource = readFileSync(expirationPolicyHookPath, 'utf8')
  const appSource = readFileSync(appPath, 'utf8')

  assert.equal(hookSource.includes("const [expirationMode, setExpirationMode] = useState(EXPIRATION_MODE.BEST_PRACTICE)"), true)
  assert.equal(hookSource.includes("const [expirationDate, setExpirationDate] = useState('')"), true)
  // Exactly one useState call for expiration mode and one for expiration date - not two
  // independent per-platform pairs.
  assert.equal((hookSource.match(/useState\(EXPIRATION_MODE\.BEST_PRACTICE\)/g) || []).length, 1)

  // App.jsx no longer declares this state itself - it consumes the hook, and the old
  // per-platform state pairs never existed anywhere.
  assert.equal(appSource.includes("import { useExpirationPolicy } from './hooks/useExpirationPolicy.js'"), true)
  assert.equal(appSource.includes('useExpirationPolicy()'), true)
  assert.equal(appSource.includes('useState(EXPIRATION_MODE.BEST_PRACTICE)'), false)
  assert.equal(appSource.includes('defenderExpirationMode'), false)
  assert.equal(appSource.includes('defenderExpirationDate'), false)
  assert.equal(appSource.includes('crowdStrikeExpirationMode'), false)
  assert.equal(appSource.includes('crowdStrikeExpirationDate'), false)
})

test('Best Practice is the default expiration mode', () => {
  const hookSource = readFileSync(expirationPolicyHookPath, 'utf8')

  assert.equal(hookSource.includes("const [expirationMode, setExpirationMode] = useState(EXPIRATION_MODE.BEST_PRACTICE)"), true)
  assert.equal(EXPIRATION_MODE_OPTIONS[0].value, EXPIRATION_MODE.BEST_PRACTICE)
  assert.equal(EXPIRATION_MODE_OPTIONS[0].label, 'Best Practice')
})

test('Clear resets shared Expiration mode to Best Practice and clears any manually selected date', () => {
  const source = readFileSync(appPath, 'utf8')

  const clearStart = source.indexOf('const handleClear = () => {')
  const clearEnd = source.indexOf('\n  }', clearStart)
  assert.notEqual(clearStart, -1)
  const clearBody = source.slice(clearStart, clearEnd)

  assert.equal(clearBody.includes('setExpirationMode(EXPIRATION_MODE.BEST_PRACTICE)'), true)
  assert.equal(clearBody.includes("setExpirationDate('')"), true)
})

test('Best Practice export resolution uses a per-row/per-type resolver from expirationPolicy.js, reusing the platform formatters', () => {
  const hookSource = readFileSync(expirationPolicyHookPath, 'utf8')
  const appSource = readFileSync(appPath, 'utf8')

  assert.equal(hookSource.includes("from '../services/expirationPolicy.js'"), true)
  assert.equal(hookSource.includes('formatCrowdStrikeBestPracticeExpiration'), true)
  assert.equal(hookSource.includes('formatDefenderBestPracticeExpirationTime'), true)
  assert.equal(hookSource.includes('const resolveDefenderExpirationTime = expirationMode === EXPIRATION_MODE.BEST_PRACTICE'), true)
  assert.equal(hookSource.includes('const resolveCrowdStrikeExpiration = expirationMode === EXPIRATION_MODE.BEST_PRACTICE'), true)

  // App.jsx no longer computes the resolvers itself - it just wires the hook's output through to
  // the export handlers.
  assert.equal(appSource.includes("from './services/expirationPolicy.js'"), false)
  assert.equal(appSource.includes('expirationTime: resolveDefenderExpirationTime,'), true)
  assert.equal(appSource.includes('expiration: resolveCrowdStrikeExpiration,'), true)
})

// ==================================================
// Best Practice helper text (UX refinement 1)
// ==================================================

test('BEST_PRACTICE_EXPIRATION_HELPER_TEXT exists with the exact required copy (no redundant "Best Practice" repetition)', () => {
  const source = readFileSync(exportExpirationPath, 'utf8')

  assert.equal(
    source.includes("export const BEST_PRACTICE_EXPIRATION_HELPER_TEXT = 'Automatically applies the recommended expiration based on IOC type.'"),
    true,
  )
  // The selected value directly above the helper already says "Best Practice" - the helper copy
  // itself must not repeat that phrase.
  assert.equal(source.includes('Best Practice automatically applies'), false)
})

test('Compact Export Settings labels (Campaign name, Default Category, Expiration, Severity) share one consistent label-column class in both workflows', () => {
  const source = readFileSync(controlPanelPath, 'utf8')

  assert.equal(source.includes('<label className="field-label setting-row-label" htmlFor="campaignNameInput">'), true)
  assert.equal(source.includes('<label className="field-label setting-row-label" htmlFor="defaultCategorySelect">'), true)
  assert.equal(source.includes('<label className="field-label setting-row-label" htmlFor="defenderExpirationMode">'), true)
  assert.equal(source.includes('<label className="field-label setting-row-label" htmlFor="crowdstrikeSeverity">'), true)
  assert.equal(source.includes('<label className="field-label setting-row-label" htmlFor="crowdstrikeExpirationMode">'), true)

  // Description and the Include-domains toggle intentionally do NOT join this aligned column -
  // Description stays a full vertical setting, and the toggle uses its own space-between header.
  assert.equal(source.includes('<label className="field-label setting-row-label" htmlFor="crowdstrikeDescription">'), false)
  assert.equal(source.includes('<label className="field-label setting-row-label" htmlFor="crowdstrikeDomainExportToggle">'), false)
})

test('Severity now shares the same analysis-option-row row treatment as the other compact settings (consistent gap/spacing grammar)', () => {
  const source = readFileSync(controlPanelPath, 'utf8')

  const severityLabelIndex = source.indexOf('htmlFor="crowdstrikeSeverity"')
  assert.notEqual(severityLabelIndex, -1)

  const severityRowStart = source.lastIndexOf('<div className="control-row', severityLabelIndex)
  assert.notEqual(severityRowStart, -1)

  const rowOpenTagEnd = source.indexOf('>', severityRowStart)
  const rowOpenTag = source.slice(severityRowStart, rowOpenTagEnd)
  assert.equal(rowOpenTag.includes('control-row analysis-option-row'), true)
})

test('setting-row-label CSS gives the compact rows a shared label-column width, scoped away from Lookback/section-heading/Description/toggle labels', () => {
  const cssSource = readFileSync(appStylesPath, 'utf8')
  const controlPanelSource = readFileSync(controlPanelPath, 'utf8')
  const appSource = readFileSync(appPath, 'utf8')

  assert.equal(cssSource.includes('.setting-row-label {'), true)
  assert.equal(cssSource.includes('min-width: 9.5rem;'), true)

  // Not applied to the Lookback label (out of scope - a different section, "Do not change Lookback").
  assert.equal(appSource.includes('setting-row-label'), false)
  // Not applied to the Export Settings section heading label.
  assert.equal(controlPanelSource.includes('field-label setting-row-label analysis-options-label'), false)
})

test('The Best Practice helper note is indented to align under the Expiration control, not styled as an unrelated full-width paragraph', () => {
  const cssSource = readFileSync(appStylesPath, 'utf8')

  const ruleStart = cssSource.indexOf('.expiration-best-practice-note {')
  const ruleEnd = cssSource.indexOf('}', ruleStart)
  const rule = cssSource.slice(ruleStart, ruleEnd)

  assert.equal(/margin:\s*0\.35rem 0 0 10rem;/.test(rule), true)
})

test('CrowdStrike Include-domains explanatory copy visually belongs to its toggle (tight gap, muted, smaller than the field label)', () => {
  const cssSource = readFileSync(appStylesPath, 'utf8')

  const rowRuleStart = cssSource.indexOf('.crowdstrike-domain-export-row {')
  const rowRuleEnd = cssSource.indexOf('}', rowRuleStart)
  const rowRule = cssSource.slice(rowRuleStart, rowRuleEnd)
  assert.equal(rowRule.includes('gap: 0.4rem;'), true)
  // Consistent "Setting" level top spacing with the other rows (Severity/Expiration/Description).
  assert.equal(rowRule.includes('margin-top: 1rem;'), true)

  const noteRuleStart = cssSource.indexOf('.crowdstrike-domain-export-note {')
  const noteRuleEnd = cssSource.indexOf('}', noteRuleStart)
  const noteRule = cssSource.slice(noteRuleStart, noteRuleEnd)
  assert.equal(/font-size:\s*0\.86rem/.test(noteRule), true)
})

test('No app CSS targets the native date-input calendar popup, weekend coloring, or :invalid state - the browser/OS popup is left alone', () => {
  const cssSource = readFileSync(appStylesPath, 'utf8')

  assert.equal(cssSource.includes('type="date"'), false)
  assert.equal(cssSource.includes("type='date'"), false)
  assert.equal(cssSource.includes(':invalid'), false)
  assert.equal(cssSource.includes('::-webkit-datetime'), false)
  assert.equal(cssSource.includes('color-scheme'), false)

  // The only date-input-specific rules style the text input box itself and its picker icon -
  // never the popup calendar the OS/browser renders.
  const iconRuleStart = cssSource.indexOf('.expiration-date-input::-webkit-calendar-picker-indicator {')
  assert.notEqual(iconRuleStart, -1)
  const iconRuleEnd = cssSource.indexOf('}', iconRuleStart)
  assert.equal(cssSource.slice(iconRuleStart, iconRuleEnd).includes('color:'), false)
})

test('The Best Practice helper note is rendered by one shared BestPracticeExpirationNote helper, used in both the Defender and CrowdStrike Expiration UI', () => {
  const source = readFileSync(controlPanelPath, 'utf8')

  assert.equal(source.includes('BEST_PRACTICE_EXPIRATION_HELPER_TEXT'), true)
  assert.equal(source.includes('function BestPracticeExpirationNote({ expirationMode })'), true)
  assert.equal(source.includes('className="muted expiration-best-practice-note"'), true)

  // Rendered exactly twice - once per workflow's Expiration control - reusing the same component
  // rather than duplicating the condition/copy.
  assert.equal((source.match(/<BestPracticeExpirationNote expirationMode=\{expirationMode\} \/>/g) || []).length, 2)

  // Never a new card/banner - it uses the existing "muted" helper-text style, like the Lookback
  // and CrowdStrike-domain-export notes it sits alongside.
  assert.equal(source.includes('expiration-best-practice-note-card'), false)
  assert.equal(source.includes('expiration-best-practice-banner'), false)
})

test('The Best Practice helper note shows only when expirationMode === BEST_PRACTICE, never for Never expires or Expires on date', () => {
  const source = readFileSync(controlPanelPath, 'utf8')

  const helperStart = source.indexOf('function BestPracticeExpirationNote({ expirationMode })')
  const helperEnd = source.indexOf('\n}', helperStart)
  const helperBody = source.slice(helperStart, helperEnd)

  assert.equal(helperBody.includes('if (expirationMode !== EXPIRATION_MODE.BEST_PRACTICE) {'), true)
  assert.equal(helperBody.includes('return null'), true)
  // A single guard clause, not a per-mode branch - Never/Expires-on-date are both simply "not
  // Best Practice" and fall through to the same null.
  assert.equal(helperBody.includes('EXPIRATION_MODE.NEVER'), false)
  assert.equal(helperBody.includes('EXPIRATION_MODE.EXPIRES_ON_DATE'), false)
})

test('The Best Practice helper note is placed immediately after its Expiration control in both workflows', () => {
  const source = readFileSync(controlPanelPath, 'utf8')

  const defenderExpirationRowEnd = source.indexOf('</div>', source.indexOf('htmlFor="defenderExpirationMode"'))
  const defenderNoteIndex = source.indexOf('<BestPracticeExpirationNote', defenderExpirationRowEnd)
  assert.notEqual(defenderNoteIndex, -1)
  assert.ok(defenderNoteIndex - defenderExpirationRowEnd < 60, 'Defender helper note must be immediately adjacent to the Expiration control')

  const crowdStrikeExpirationRowEnd = source.indexOf('</div>', source.indexOf('htmlFor="crowdstrikeExpirationMode"'))
  const crowdStrikeNoteIndex = source.indexOf('<BestPracticeExpirationNote', crowdStrikeExpirationRowEnd)
  assert.notEqual(crowdStrikeNoteIndex, -1)
  assert.ok(crowdStrikeNoteIndex - crowdStrikeExpirationRowEnd < 60, 'CrowdStrike helper note must be immediately adjacent to the Expiration control')

  // The native date-input UI itself is untouched.
  assert.equal((source.match(/type="date"/g) || []).length, 2)
})

// ==================================================
// SenderEmailAddress Best Practice recommendation (UX refinement 2)
// ==================================================

test('SenderEmailAddress values no longer render a Best Practice chip (or any recommendation) inside Detected Indicators', () => {
  const source = readFileSync(indicatorResultsPath, 'utf8')

  assert.equal(source.includes('isSenderEmailAddressIndicator'), false)
  assert.equal(source.includes('getSenderEmailAddressRecommendationText'), false)
  assert.equal(source.includes('senderEmailRecommendationText'), false)
  assert.equal(source.includes('sender-email-recommendation-chip'), false)
  assert.equal(source.includes('chip-recommended'), false)
  assert.equal(/expirationPolicy\.js/.test(source), false)

  // The per-indicator row is back to its plain value + existing warning-toggle presentation -
  // nothing else was inserted between the value span and the (unrelated) Infrastructure Guard
  // warning block, so no extra width/scroll was introduced.
  const valueIndex = source.indexOf('<span className="indicator-value">{getIndicatorDisplayValue(ioc, displayMode)}</span>')
  assert.notEqual(valueIndex, -1)
  const nextMeaningfulMarkup = source.indexOf('{showWarning && (', valueIndex)
  const between = source.slice(valueIndex + '<span className="indicator-value">{getIndicatorDisplayValue(ioc, displayMode)}</span>'.length, nextMeaningfulMarkup).trim()
  assert.equal(between, '')
})

test('The obsolete recommendation-chip CSS (chip-recommended) was removed; unrelated pre-existing chip-ok/chip-bad variants were not touched', () => {
  const cssSource = readFileSync(appStylesPath, 'utf8')

  assert.equal(cssSource.includes('.chip-recommended'), false)
  assert.equal(cssSource.includes('sender-email-recommendation-chip'), false)
  // .chip (the generic badge class, still used elsewhere e.g. indicator-group-count) and the
  // pre-existing chip-ok/chip-bad status variants must remain - they were not introduced solely
  // for this feature and have other/potential other users.
  assert.equal(cssSource.includes('.chip {'), true)
  assert.equal(cssSource.includes('.chip-ok {'), true)
  assert.equal(cssSource.includes('.chip-bad {'), true)

  const indicatorResultsSource = readFileSync(indicatorResultsPath, 'utf8')
  assert.equal(indicatorResultsSource.includes('className="chip indicator-group-count"'), true)
})

test('The recommendation wording (in its new advisory location) never claims CrowdStrike blocking/export eligibility for SenderEmailAddress', () => {
  const defenderExportNoticeSource = readFileSync(defenderExportNoticePath, 'utf8')
  const additionalInvestigationSource = readFileSync(additionalInvestigationGuidancePath, 'utf8')

  assert.equal(/crowdstrike/i.test(defenderExportNoticeSource), false)
  assert.equal(/crowdstrike/i.test(additionalInvestigationSource), false)
})

test('getSenderEmailAddressRecommendationText resolves to 365 days, derived from the centralized Best Practice policy (no unrelated duplicate literal)', () => {
  const source = readFileSync(expirationPolicyPath, 'utf8')

  const functionStart = source.indexOf('export function getSenderEmailAddressRecommendationText')
  const functionEnd = source.indexOf('\n}', functionStart)
  const functionBody = source.slice(functionStart, functionEnd)

  assert.equal(functionBody.includes("getBestPracticeRetentionDays('SenderEmailAddress')"), true)
  // The days value is interpolated, not a second hardcoded "365" literal in the returned string.
  assert.equal(/`Best Practice: block the sender email address for \$\{retentionDays\} days\.`/.test(functionBody), true)
  assert.equal(functionBody.includes('365'), false)
})

test('The Best Practice recommendation is appended to the existing email advisories via one shared, reused helper - not duplicated inline', () => {
  const defenderExportNoticeSource = readFileSync(defenderExportNoticePath, 'utf8')
  const additionalInvestigationSource = readFileSync(additionalInvestigationGuidancePath, 'utf8')

  assert.equal(defenderExportNoticeSource.includes("from './expirationPolicy.js'"), true)
  assert.equal(defenderExportNoticeSource.includes('getSenderEmailAddressRecommendationText'), true)
  assert.equal(defenderExportNoticeSource.includes("'Best Practice: block the sender email address for"), false)

  assert.equal(additionalInvestigationSource.includes("from './expirationPolicy.js'"), true)
  assert.equal(additionalInvestigationSource.includes('getSenderEmailAddressRecommendationText'), true)
  assert.equal(additionalInvestigationSource.includes("'Best Practice: block the sender email address for"), false)
})

test('No new/duplicate email advisory component or banner was introduced - only the two existing message-builders were extended', () => {
  const appSource = readFileSync(appPath, 'utf8')

  // Still exactly one AdditionalInvestigationCard usage and one defender-export-note render -
  // both pre-existing, neither duplicated.
  assert.equal((appSource.match(/<AdditionalInvestigationCard/g) || []).length, 1)
  assert.equal((appSource.match(/buildDefenderExportNotice\(/g) || []).length, 1)
})

test('The email recommendation is read-only in both advisory builders: neither touches expirationMode/expirationDate nor triggers export/blocking', () => {
  const defenderExportNoticeSource = readFileSync(defenderExportNoticePath, 'utf8')
  const additionalInvestigationSource = readFileSync(additionalInvestigationGuidancePath, 'utf8')

  for (const source of [defenderExportNoticeSource, additionalInvestigationSource]) {
    assert.equal(source.includes('setExpirationMode'), false)
    assert.equal(source.includes('setExpirationDate'), false)
    assert.equal(source.includes('onExpirationModeChange'), false)
    assert.equal(source.includes('onExpirationDateChange'), false)
    assert.equal(source.includes('downloadDefenderCsv'), false)
    assert.equal(source.includes('exportCrowdStrikeBlockingCsv'), false)
  }

  // Both remain plain string-returning message builders - no new rendering/severity concept was
  // introduced here; the existing rendering component (ControlPanel/AdditionalInvestigationCard)
  // and its existing visual style are unchanged by this refinement.
})

test('The rendering of both existing advisories (visual style/severity) is unchanged - only the message text they receive grew a sentence', () => {
  const controlPanelSource = readFileSync(controlPanelPath, 'utf8')
  const appSource = readFileSync(appPath, 'utf8')

  assert.equal(controlPanelSource.includes('className="info-message defender-export-note defender-export-note-warning" role="status" aria-live="polite"'), true)
  assert.equal(appSource.includes('<AdditionalInvestigationCard message={additionalInvestigationMessage} />'), true)
})

test('SenderEmailAddress export behavior is unchanged: buildDefenderCsv still excludes it, and it is still absent from the CrowdStrike-supported type list', () => {
  const defenderSource = readFileSync(defenderCsvPath, 'utf8')
  const crowdstrikeSource = readFileSync(crowdstrikeBlockingExportPath, 'utf8')

  assert.equal(defenderSource.includes("if (indicatorType === 'senderemailaddress') {"), true)
  assert.equal(/senderemailaddress|senderemail/i.test(crowdstrikeSource), false)
})

test('The pre-existing CrowdStrike eligibility note in ControlPanel is unchanged by this refinement', () => {
  const source = readFileSync(controlPanelPath, 'utf8')

  assert.equal(source.includes('Only IPv4, MD5, and SHA256 indicators are eligible for the CrowdStrike monitoring/blocking CSV.'), true)
  assert.equal(source.includes('className="info-message crowdstrike-eligibility-note" role="status" aria-live="polite"'), true)
})

test('Existing IOC-type Best Practice policy values are unchanged by this refinement', () => {
  const source = readFileSync(expirationPolicyPath, 'utf8')

  assert.equal(source.includes('ipaddress: 90,'), true)
  assert.equal(source.includes('domainname: 90,'), true)
  assert.equal(source.includes('url: 365,'), true)
  assert.equal(source.includes('filesha256: null,'), true)
  assert.equal(source.includes('senderemailaddress: 365,'), true)
  assert.equal(source.includes('emaildomain'), false)
  assert.equal(source.includes('filename:'), false)
})

test('Both Defender and CrowdStrike Expiration controls consume the same shared expirationMode/expirationDate props and handlers', () => {
  const source = readFileSync(controlPanelPath, 'utf8')

  // Prop declarations: shared, singular - no per-platform variants remain.
  assert.equal(source.includes('  expirationMode,'), true)
  assert.equal(source.includes('  expirationDate,'), true)
  assert.equal(source.includes('  onExpirationModeChange,'), true)
  assert.equal(source.includes('  onExpirationDateChange,'), true)
  assert.equal(source.includes('defenderExpirationMode,'), false)
  assert.equal(source.includes('crowdStrikeExpirationMode,'), false)

  // Both the Defender and the CrowdStrike Expiration <ThemedSelect> read/write the same state.
  assert.equal((source.match(/value=\{expirationMode\}/g) || []).length, 2)
  assert.equal((source.match(/onValueChange=\{onExpirationModeChange\}/g) || []).length, 2)

  // Both date <input>s read/write the same state.
  assert.equal((source.match(/value=\{expirationDate\}/g) || []).length, 2)
  assert.equal((source.match(/onChange=\{\(event\) => onExpirationDateChange\(event\.target\.value\)\}/g) || []).length, 2)
})

test('App.jsx passes the exact same expiration state and handlers to ControlPanel for both workflows (no per-platform props)', () => {
  const source = readFileSync(appPath, 'utf8')

  assert.equal(source.includes('expirationMode={expirationMode}'), true)
  assert.equal(source.includes('expirationDate={expirationDate}'), true)
  assert.equal(source.includes('onExpirationModeChange={setExpirationMode}'), true)
  assert.equal(source.includes('onExpirationDateChange={setExpirationDate}'), true)

  // Each prop/handler is wired exactly once - there is nothing left to keep two copies in sync.
  assert.equal((source.match(/expirationMode=\{expirationMode\}/g) || []).length, 1)
  assert.equal((source.match(/onExpirationModeChange=\{setExpirationMode\}/g) || []).length, 1)
})

test('Selecting Expires on date (or Never expires) in either workflow is automatically reflected in the other, because both read the same state', () => {
  const source = readFileSync(controlPanelPath, 'utf8')

  // Both gates test the identical shared variable, not two independently-settable variables -
  // so setting it once necessarily changes what both branches would render.
  assert.equal((source.match(/\{expirationMode === EXPIRATION_MODE\.EXPIRES_ON_DATE && \(/g) || []).length, 2)
  assert.equal(source.includes('defenderExpirationMode ==='), false)
  assert.equal(source.includes('crowdStrikeExpirationMode ==='), false)
})

test('Switching workflows does not copy, reset, or transform expiration state', () => {
  const source = readFileSync(appPath, 'utf8')

  // The only place expiration state is reset is handleClear (a full session reset) - not the
  // workflow-mode setter, and not the workflow-transition effect that runs on mode changes.
  const workflowModeChangeIndex = source.indexOf('onWorkflowModeChange={setWorkflowMode}')
  assert.notEqual(workflowModeChangeIndex, -1)
  // setWorkflowMode is passed directly as the handler - no wrapper function touches expiration.
  assert.equal(source.includes('const handleWorkflowModeChange'), false)

  const transitionEffectStart = source.indexOf('if (workflowMode === displayedWorkflowMode) {')
  const transitionEffectEnd = source.indexOf('}, [workflowMode, displayedWorkflowMode])')
  assert.notEqual(transitionEffectStart, -1)
  assert.notEqual(transitionEffectEnd, -1)
  const transitionEffectBody = source.slice(transitionEffectStart, transitionEffectEnd)
  assert.equal(/expiration/i.test(transitionEffectBody), false)
})

test('Expires on date renders a native <input type="date"> gated by EXPIRATION_MODE.EXPIRES_ON_DATE for both platforms', () => {
  const source = readFileSync(controlPanelPath, 'utf8')

  assert.equal((source.match(/type="date"/g) || []).length, 2)
  assert.equal((source.match(/\{expirationMode === EXPIRATION_MODE\.EXPIRES_ON_DATE && \(/g) || []).length, 2)
  // No third-party date-picker dependency was introduced.
  assert.equal(source.includes('react-datepicker'), false)
  assert.equal(source.includes('flatpickr'), false)
})

test('Never expires renders no date input and requires no date value', () => {
  const source = readFileSync(controlPanelPath, 'utf8')

  // Both date inputs are exclusively inside their EXPIRES_ON_DATE-gated block - structurally,
  // when mode is NEVER neither <input type="date"> can render.
  const defenderGateIndex = source.indexOf('{expirationMode === EXPIRATION_MODE.EXPIRES_ON_DATE && (')
  const defenderDateInputIndex = source.indexOf('type="date"', defenderGateIndex)
  const defenderGateCloseIndex = source.indexOf(')}', defenderDateInputIndex)
  assert.ok(defenderDateInputIndex > defenderGateIndex && defenderDateInputIndex < defenderGateCloseIndex)
})

test('Minimum selectable expiration date is tomorrow, sourced from getMinimumExpirationDate()', () => {
  const controlPanelSource = readFileSync(controlPanelPath, 'utf8')
  const expirationSource = readFileSync(exportExpirationPath, 'utf8')

  assert.equal(controlPanelSource.includes('const minExpirationDate = getMinimumExpirationDate()'), true)
  assert.equal(controlPanelSource.includes('min={minExpirationDate}'), true)
  assert.equal((controlPanelSource.match(/min=\{minExpirationDate\}/g) || []).length, 2)

  const minDateFunctionStart = expirationSource.indexOf('export function getMinimumExpirationDate')
  const minDateFunctionEnd = expirationSource.indexOf('}', minDateFunctionStart)
  const minDateFunctionBody = expirationSource.slice(minDateFunctionStart, minDateFunctionEnd)
  assert.equal(minDateFunctionBody.includes('getDate() + 1'), true)
})

test('An invalid/missing expiration date blocks BOTH Defender and CrowdStrike exports, since they share one validity flag', () => {
  const hookSource = readFileSync(expirationPolicyHookPath, 'utf8')
  const source = readFileSync(appPath, 'utf8')

  assert.equal(hookSource.includes('const isExpirationValid = isExpirationConfigValid({ mode: expirationMode, date: expirationDate })'), true)
  // Exactly one shared validity flag - not two independent ones.
  assert.equal((hookSource.match(/isExpirationConfigValid\(/g) || []).length, 1)
  // App.jsx no longer computes validity itself - it just consumes isExpirationValid from the hook.
  assert.equal(source.includes('isExpirationConfigValid'), false)
  assert.equal((source.match(/\|\| !isExpirationValid/g) || []).length, 2)

  // Defense in depth: the export handlers also refuse to run, not just the disabled attribute.
  assert.equal((source.match(/if \(!isExpirationValid\) \{/g) || []).length, 2)
  assert.equal((source.match(/setErrorMessage\(EXPIRATION_EXPORT_BLOCKED_MESSAGE\)/g) || []).length, 2)

  // Never silently falls back to Never expires, and never auto-picks a date.
  const exportHandlersSection = source.slice(source.indexOf('const handleDefenderExport'), source.indexOf('const handleClear'))
  assert.equal(exportHandlersSection.includes('setExpirationMode'), false)
  assert.equal(exportHandlersSection.includes('setExpirationDate'), false)
})

test('Changing expiration does not require re-analysis - it is absent from the parse/analysis payload', () => {
  const source = readFileSync(appPath, 'utf8')

  const payloadBuilderStart = source.indexOf('const buildCombinedPayload = useCallback')
  const payloadBuilderEnd = source.indexOf('}, [lookbackDays, campaignName, defaultCategory])')
  assert.notEqual(payloadBuilderStart, -1)
  assert.notEqual(payloadBuilderEnd, -1)

  const payloadBuilderBody = source.slice(payloadBuilderStart, payloadBuilderEnd)
  assert.equal(/expiration/i.test(payloadBuilderBody), false)

  // The Analyze IOCs handler never reads expiration state either.
  const handleProcessStart = source.indexOf('const handleProcess = useCallback')
  const handleProcessEnd = source.indexOf('[backendConnectionState, buildCombinedPayload, onBackendStateChange, queuedFiles, rawText, sessionManualRawText]')
  const handleProcessBody = source.slice(handleProcessStart, handleProcessEnd)
  assert.equal(/expiration/i.test(handleProcessBody), false)
})

// ==================================================
// Inactivity / Session idle
// ==================================================

test('Inactivity timeout is exactly 15 minutes and useSessionIdle uses the shared constant (not a local literal)', () => {
  const sessionIdleSource = readFileSync(sessionIdlePath, 'utf8')
  const hookSource = readFileSync(sessionIdleHookPath, 'utf8')
  const appSource = readFileSync(appPath, 'utf8')

  assert.equal(sessionIdleSource.includes('export const INACTIVITY_TIMEOUT_MS = 15 * 60 * 1000'), true)
  assert.equal(hookSource.includes('}, INACTIVITY_TIMEOUT_MS)'), true)
  assert.equal(hookSource.includes('900000'), false)

  // App.jsx no longer contains this timer logic at all - only the hook call.
  assert.equal(appSource.includes('const isSessionIdle = useSessionIdle()'), true)
  assert.equal(appSource.includes('INACTIVITY_TIMEOUT_MS'), false)
})

test('Session idle defaults to false and is not shown during normal activity', () => {
  const source = readFileSync(sessionIdleHookPath, 'utf8')

  assert.equal(source.includes("const [isSessionIdle, setIsSessionIdle] = useState(false)"), true)
})

test('Session idle UI renders exactly the required title and supporting copy, sourced from shared constants', () => {
  const appSource = readFileSync(appPath, 'utf8')
  const sessionIdleSource = readFileSync(sessionIdlePath, 'utf8')

  assert.equal(sessionIdleSource.includes("export const SESSION_IDLE_TITLE = 'Session idle'"), true)
  assert.equal(
    sessionIdleSource.includes(
      "export const SESSION_IDLE_MESSAGE = 'No activity for 15 minutes. The backend may need to reconnect on your next action.'",
    ),
    true,
  )
  assert.equal(appSource.includes('<p className="session-idle-banner-title">{SESSION_IDLE_TITLE}</p>'), true)
  assert.equal(appSource.includes('<p className="muted session-idle-banner-body">{SESSION_IDLE_MESSAGE}</p>'), true)
})

test('Session idle copy never claims the backend is disconnected/offline/unavailable', () => {
  const sessionIdleSource = readFileSync(sessionIdlePath, 'utf8')
  const loweredSource = sessionIdleSource.toLowerCase()

  assert.equal(loweredSource.includes('disconnected'), false)
  assert.equal(loweredSource.includes('offline'), false)
  assert.equal(loweredSource.includes('unavailable'), false)
  assert.equal(loweredSource.includes('connection lost'), false)
})

test('Meaningful activity clears Session idle and reschedules the inactivity timer in one centralized handler', () => {
  const source = readFileSync(sessionIdleHookPath, 'utf8')

  const handlerStart = source.indexOf('const handleSessionActivity = () => {')
  const handlerEnd = source.indexOf('}', source.indexOf('scheduleIdleTimer()', handlerStart)) + 1
  assert.notEqual(handlerStart, -1)
  const handlerBody = source.slice(handlerStart, handlerEnd)

  assert.equal(handlerBody.includes('setIsSessionIdle((current) => (current ? false : current))'), true)
  assert.equal(handlerBody.includes('scheduleIdleTimer()'), true)

  // Registered once via a small, centralized, imported event-name list - not scattered per component.
  assert.equal(source.includes('SESSION_ACTIVITY_EVENT_NAMES.forEach((eventName) => {'), true)
  assert.equal((source.match(/window\.addEventListener\(eventName, handleSessionActivity/g) || []).length, 1)
})

test('Reaching the inactivity threshold makes zero backend calls - no health check, fetch, or polling', () => {
  const source = readFileSync(sessionIdleHookPath, 'utf8')

  assert.equal(source.includes('checkBackendHealth'), false)
  assert.equal(source.includes('fetch('), false)
  assert.equal(source.includes('runHealthCheck'), false)
  assert.equal(source.includes('parseIocsWithMetadata'), false)
  assert.equal(source.includes('setInterval'), false)

  // No setInterval-based polling exists anywhere in App.jsx either (session-wide guarantee).
  const appSource = readFileSync(appPath, 'utf8')
  assert.equal(appSource.includes('setInterval('), false)
})

test('Actual backend connectivity failure takes precedence - Session idle never renders unless backend is CONNECTED', () => {
  const source = readFileSync(appPath, 'utf8')

  const idleBannerIndex = source.indexOf('className="card session-idle-banner"')
  const idleConditionIndex = source.lastIndexOf('{backendConnectionState === BACKEND_CONNECTION_STATES.CONNECTED && isSessionIdle && (', idleBannerIndex)

  assert.notEqual(idleBannerIndex, -1)
  assert.notEqual(idleConditionIndex, -1)
  assert.ok(idleConditionIndex < idleBannerIndex)

  // The idle banner and the backend-status banner are two separate elements - never collapsed
  // into one combined status block.
  const backendStatusIndex = source.indexOf('className={`card backend-status backend-status-${backendStatusContent.tone}`}')
  assert.notEqual(backendStatusIndex, -1)
  assert.ok(backendStatusIndex < idleConditionIndex, 'backend-status banner and session-idle banner must be two distinct sections')
})

test('Existing Refresh page recovery and backend-status behavior are unaffected by the inactivity feature', () => {
  const source = readFileSync(appPath, 'utf8')

  assert.equal(source.includes('const showBackendRefreshAction = shouldShowBackendRefreshAction(backendConnectionState)'), true)
  assert.equal(source.includes('onClick={() => window.location.reload()}'), true)
  assert.equal((source.match(/window\.location\.reload\(\)/g) || []).length, 1)
})

test('Idle timer and activity listeners are symmetrically cleaned up on unmount', () => {
  const source = readFileSync(sessionIdleHookPath, 'utf8')

  const effectStart = source.indexOf('const clearIdleTimer = () => {')
  const effectEnd = source.indexOf('}, [])', effectStart) + '}, [])'.length
  const effectBody = source.slice(effectStart, effectEnd)

  const addListenerCalls = (effectBody.match(/window\.addEventListener\(eventName, handleSessionActivity/g) || []).length
  const removeListenerCalls = (effectBody.match(/window\.removeEventListener\(eventName, handleSessionActivity\)/g) || []).length
  assert.equal(addListenerCalls, 1)
  assert.equal(removeListenerCalls, 1)

  // The cleanup function clears the pending timer as well as removing listeners.
  const cleanupStart = effectBody.indexOf('return () => {')
  const cleanupBody = effectBody.slice(cleanupStart)
  assert.equal(cleanupBody.includes('clearIdleTimer()'), true)
})

test('Activity tracking never calls preventDefault/stopPropagation and listens passively', () => {
  const source = readFileSync(sessionIdleHookPath, 'utf8')

  const handlerStart = source.indexOf('const handleSessionActivity = () => {')
  const handlerEnd = source.indexOf('}', source.indexOf('scheduleIdleTimer()', handlerStart)) + 1
  const handlerBody = source.slice(handlerStart, handlerEnd)

  assert.equal(handlerBody.includes('preventDefault'), false)
  assert.equal(handlerBody.includes('stopPropagation'), false)
  assert.equal(source.includes("{ passive: true })"), true)
})

test('Activity tracking now lives in its own hook file, entirely separate from the global Escape handler in App.jsx', () => {
  const appSource = readFileSync(appPath, 'utf8')
  const hookSource = readFileSync(sessionIdleHookPath, 'utf8')

  const escapeEffectStart = appSource.indexOf("if (event.key === 'Escape') {")
  const escapeEffectEnd = appSource.indexOf('if (event.ctrlKey && event.shiftKey', escapeEffectStart)
  const escapeBlock = appSource.slice(escapeEffectStart, escapeEffectEnd)

  // The Escape block is untouched: editable-target guard still short-circuits before Clear,
  // still never blurs, and still never calls preventDefault ahead of the guard.
  assert.equal(escapeBlock.includes("targetTagName === 'INPUT'"), true)
  assert.equal(escapeBlock.includes("targetTagName === 'TEXTAREA'"), true)
  assert.equal(escapeBlock.includes('event.target?.isContentEditable'), true)
  assert.equal(escapeBlock.includes('.blur()'), false)

  // Not just a different effect within App.jsx - the inactivity-tracking logic doesn't exist
  // in App.jsx at all any more (stronger separation than before the extraction).
  assert.equal(appSource.includes('handleSessionActivity'), false)
  assert.equal(appSource.includes('SESSION_ACTIVITY_EVENT_NAMES'), false)
  assert.equal(hookSource.includes('handleSessionActivity'), true)
})

