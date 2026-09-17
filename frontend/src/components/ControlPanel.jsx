import { useCallback, useEffect, useRef, useState } from 'react'
import { DEFENDER_CATEGORY_OPTIONS } from '../services/defenderCategories.js'
import {
  BEST_PRACTICE_EXPIRATION_HELPER_TEXT,
  EXPIRATION_MODE,
  EXPIRATION_MODE_OPTIONS,
  getMinimumExpirationDate,
} from '../services/exportExpiration.js'
import { BEST_PRACTICE_SUMMARY_ROWS } from '../services/expirationPolicy.js'
import { WORKFLOW_MODE } from '../services/workflowMode.js'
import Icon from './Icon.jsx'
import ThemedSelect from './ThemedSelect.jsx'

// Shared between the Defender and CrowdStrike Expiration controls so the condition and copy
// can never drift apart between the two workflows - the underlying expirationMode is one shared
// state (see App.jsx), so this note is identical wherever it renders.
function BestPracticeExpirationNote({ expirationMode }) {
  if (expirationMode !== EXPIRATION_MODE.BEST_PRACTICE) {
    return null
  }

  return <p className="muted expiration-best-practice-note">{BEST_PRACTICE_EXPIRATION_HELPER_TEXT}</p>
}

// Small hover/focus info tooltip shown next to the Expiration control when Best Practice is
// selected. Reveals via CSS (:hover / :focus-within), so it never steals focus from or interferes
// with the adjacent ThemedSelect trigger. Table rows come from BEST_PRACTICE_SUMMARY_ROWS, which
// is derived from the same policy table the CSV exporters use.
function BestPracticeInfoTooltip({ expirationMode }) {
  if (expirationMode !== EXPIRATION_MODE.BEST_PRACTICE) {
    return null
  }

  return (
    <span className="info-tooltip best-practice-info-tooltip">
      <button
        type="button"
        className="info-tooltip-trigger"
        aria-label="Best Practice expiration details"
        aria-describedby="bestPracticeInfoTooltipContent"
      >
        <Icon name="info" className="inline-icon" />
      </button>
      <span className="info-tooltip-content" role="tooltip" id="bestPracticeInfoTooltipContent">
        <span className="info-tooltip-title">Best Practice Expiration</span>
        <span className="info-tooltip-description">Recommended expiration periods based on IOC type.</span>
        <table className="info-tooltip-table">
          <tbody>
            {BEST_PRACTICE_SUMMARY_ROWS.map((row) => (
              <tr key={row.label}>
                <td>{row.label}</td>
                <td>{row.text}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </span>
    </span>
  )
}

function ControlPanel({
  rawText,
  campaignName,
  defaultCategory,
  workflowMode,
  processingInFlight,
  uploadingInFlight,
  exportInFlight,
  onRawTextChange,
  onCampaignNameChange,
  onDefaultCategoryChange,
  onWorkflowModeChange,
  onProcess,
  onUpload,
  queuedFiles,
  onRemoveQueuedFile,
  onExport,
  onSecondaryExport,
  onCrowdStrikeExport,
  onClear,
  exportButtonLabel,
  exportDisabled,
  exportTitle,
  secondaryExportButtonLabel,
  secondaryExportDisabled,
  secondaryExportTitle,
  backendConnected,
  backendActionsDisabled,
  showDefenderControls,
  crowdStrikeSeverity,
  crowdStrikeDescription,
  includeDomainsInCrowdStrikeExport,
  onCrowdStrikeSeverityChange,
  onCrowdStrikeDescriptionChange,
  onIncludeDomainsInCrowdStrikeExportChange,
  crowdStrikeExportDisabled,
  crowdStrikeExportTitle,
  defenderExportNotice,
  workflowTransitionPhase,
  clearVersion,
  onRegisterOpenFilePicker,
  panelRef,
  expirationMode,
  expirationDate,
  onExpirationModeChange,
  onExpirationDateChange,
}) {
  const uploadRef = useRef(null)
  const [isDragOver, setIsDragOver] = useState(false)
  const isProcessingInputs = processingInFlight || uploadingInFlight
  const minExpirationDate = getMinimumExpirationDate()

  const openFilePicker = useCallback(() => {
    if (backendActionsDisabled) {
      return
    }

    uploadRef.current?.click()
  }, [backendActionsDisabled])

  useEffect(() => {
    setIsDragOver(false)
  }, [clearVersion])

  useEffect(() => {
    onRegisterOpenFilePicker?.(openFilePicker)

    return () => {
      onRegisterOpenFilePicker?.(null)
    }
  }, [onRegisterOpenFilePicker, openFilePicker])

  const onFilePicked = async (event) => {
    const files = Array.from(event.target.files || [])
    if (!files.length || backendActionsDisabled) {
      return
    }

    await onUpload(files)
    event.target.value = ''
  }

  const onDragOver = (event) => {
    event.preventDefault()

    if (backendActionsDisabled) {
      return
    }

    setIsDragOver(true)
  }

  const onDragLeave = (event) => {
    event.preventDefault()
    setIsDragOver(false)
  }

  const onDrop = async (event) => {
    event.preventDefault()
    setIsDragOver(false)

    if (backendActionsDisabled) {
      return
    }

    const files = Array.from(event.dataTransfer?.files || [])
    if (!files.length || backendActionsDisabled) {
      return
    }

    await onUpload(files)
  }

  return (
    <section className="card control-panel" ref={panelRef}>
      <div className="panel-top">
        <h2>Workflow</h2>
        <p className="muted">Select the target workflow first, then provide indicators for analysis.</p>
      </div>

      <div className="workflow-selector" role="group" aria-label="Workflow selector">
        <button
          type="button"
          className={`workflow-badge-button workflow-badge-button-defender${workflowMode === WORKFLOW_MODE.DEFENDER ? ' active' : ''}`}
          onClick={() => onWorkflowModeChange(WORKFLOW_MODE.DEFENDER)}
          disabled={isProcessingInputs}
          aria-pressed={workflowMode === WORKFLOW_MODE.DEFENDER}
        >
          <Icon name="defender" className="inline-icon" /> Microsoft Defender
        </button>
        <button
          type="button"
          className={`workflow-badge-button workflow-badge-button-crowdstrike${workflowMode === WORKFLOW_MODE.CROWDSTRIKE ? ' active' : ''}`}
          onClick={() => onWorkflowModeChange(WORKFLOW_MODE.CROWDSTRIKE)}
          disabled={isProcessingInputs}
          aria-pressed={workflowMode === WORKFLOW_MODE.CROWDSTRIKE}
        >
          <Icon name="crowdstrike" className="inline-icon" /> CrowdStrike
        </button>
      </div>

      <div className="panel-top">
        <h2>IOC Intake</h2>
        <p className="muted">Paste IOC text or drag and drop CSV, XLSX, or TXT files onto the text area.</p>
      </div>

      <textarea
        className={`ioc-textarea ioc-intake-textarea${isDragOver ? ' ioc-textarea-drag-over' : ''}`}
        value={rawText}
        onChange={(event) => onRawTextChange(event.target.value)}
        placeholder="Paste IOC text here"
        disabled={isProcessingInputs}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
      />

      <div className="intake-file-row">
        <button type="button" className="intake-main-action-button" onClick={openFilePicker} disabled={backendActionsDisabled}>
          <Icon name="upload" className="inline-icon" /> Browse Files
        </button>
      </div>

      {queuedFiles.length > 0 && (
        <div className="file-queue" aria-live="polite">
          {queuedFiles.map((fileEntry) => (
            <span className="file-chip" key={fileEntry.id}>
              <span>{fileEntry.name}</span>
              <button
                type="button"
                className="file-chip-remove"
                onClick={() => onRemoveQueuedFile(fileEntry.id)}
                aria-label={`Remove ${fileEntry.name}`}
                disabled={isProcessingInputs}
              >
                <Icon name="close" className="inline-icon" />
              </button>
            </span>
          ))}
        </div>
      )}

      {!backendConnected && (
        <p className="muted">Upload processing is disabled until backend connection is available.</p>
      )}

      <div className={`workflow-transition-shell workflow-transition-${workflowTransitionPhase}`}>
        <div className="button-row intake-primary-action">
          <button className="primary intake-main-action-button" type="button" onClick={onProcess} disabled={backendActionsDisabled}>
            {processingInFlight ? 'Analyzing IOCs...' : 'Analyze IOCs'}
          </button>
          {showDefenderControls && (
            <button type="button" onClick={onExport} disabled={exportDisabled} title={exportTitle}>
              <Icon name="export" className="inline-icon" /> {exportInFlight ? 'Exporting CSV...' : exportButtonLabel}
            </button>
          )}
          {!showDefenderControls && (
            <button type="button" onClick={onCrowdStrikeExport} disabled={crowdStrikeExportDisabled} title={crowdStrikeExportTitle}>
              <Icon name="export" className="inline-icon" /> Export CrowdStrike CSV
            </button>
          )}
          {!showDefenderControls && (
            <button type="button" onClick={onSecondaryExport} disabled={secondaryExportDisabled} title={secondaryExportTitle}>
              <Icon name="qradar" className="inline-icon" /> {secondaryExportButtonLabel}
            </button>
          )}
          <button type="button" className="button-clear" onClick={onClear} disabled={isProcessingInputs}>
            Clear
          </button>
        </div>

        {defenderExportNotice && (
          <div className="info-message defender-export-note defender-export-note-warning" role="status" aria-live="polite">
            <p className="defender-export-note-title">
              <Icon name="info" className="inline-icon" /> {defenderExportNotice.message}
            </p>
            <p className="defender-export-note-counts">{defenderExportNotice.countsText}</p>
          </div>
        )}

        <div className="control-row control-row-column analysis-options-heading-row">
          <label className="field-label analysis-options-label">
            {showDefenderControls ? 'Defender Export Settings' : 'CrowdStrike Export Settings'}
          </label>
          <p className="muted">
            {showDefenderControls
              ? 'These settings are applied to the generated Microsoft Defender IOC CSV file.'
              : 'These settings are applied to the generated CrowdStrike IOC CSV file.'}
          </p>
        </div>

      {showDefenderControls && (
        <div className="control-row analysis-option-row">
          <label className="field-label setting-row-label" htmlFor="campaignNameInput">Campaign name</label>
          <input
            id="campaignNameInput"
            className="campaign-input"
            type="text"
            value={campaignName}
            onChange={(event) => onCampaignNameChange(event.target.value)}
            placeholder="Optional campaign name"
            disabled={isProcessingInputs}
          />
        </div>
      )}

      {showDefenderControls && (
        <div className="control-row analysis-option-row">
          <label className="field-label setting-row-label" htmlFor="defaultCategorySelect">Default Category</label>
          <ThemedSelect
            id="defaultCategorySelect"
            label="Default Category"
            value={defaultCategory}
            onValueChange={onDefaultCategoryChange}
            disabled={isProcessingInputs}
            options={DEFENDER_CATEGORY_OPTIONS}
          />
        </div>
      )}

      {showDefenderControls && (
        <>
          <div className="control-row analysis-option-row">
            <label className="field-label setting-row-label" htmlFor="defenderExpirationMode">Expiration</label>
            <ThemedSelect
              id="defenderExpirationMode"
              label="Expiration"
              value={expirationMode}
              onValueChange={onExpirationModeChange}
              disabled={isProcessingInputs}
              options={EXPIRATION_MODE_OPTIONS}
            />
            <BestPracticeInfoTooltip expirationMode={expirationMode} />
            {expirationMode === EXPIRATION_MODE.EXPIRES_ON_DATE && (
              <input
                type="date"
                className="expiration-date-input"
                value={expirationDate}
                min={minExpirationDate}
                onChange={(event) => onExpirationDateChange(event.target.value)}
                disabled={isProcessingInputs}
                aria-label="Defender expiration date"
              />
            )}
          </div>
          <BestPracticeExpirationNote expirationMode={expirationMode} />
        </>
      )}

      {!showDefenderControls && (
        <>
          <div className="info-message crowdstrike-import-guidance-note" role="status" aria-live="polite">
            <p className="crowdstrike-import-guidance-title">
              <Icon name="info" className="inline-icon" /> When importing to CrowdStrike, use <strong>Import with metadata</strong>.
            </p>
            <p className="crowdstrike-import-guidance-body">
              Upload the generated CSV using <strong>Import with metadata</strong> to ensure all CSV fields are interpreted and applied correctly.
            </p>
          </div>

          <div className="control-row analysis-option-row">
            <label className="field-label setting-row-label" htmlFor="crowdstrikeSeverity">Severity</label>
            <ThemedSelect
              id="crowdstrikeSeverity"
              label="Severity"
              value={crowdStrikeSeverity}
              onValueChange={onCrowdStrikeSeverityChange}
              disabled={isProcessingInputs}
              options={[
                { value: 'high', label: 'high' },
                { value: 'medium', label: 'medium' },
              ]}
            />
          </div>

          <div className="control-row analysis-option-row crowdstrike-expiration-row">
            <label className="field-label setting-row-label" htmlFor="crowdstrikeExpirationMode">Expiration</label>
            <ThemedSelect
              id="crowdstrikeExpirationMode"
              label="Expiration"
              value={expirationMode}
              onValueChange={onExpirationModeChange}
              disabled={isProcessingInputs}
              options={EXPIRATION_MODE_OPTIONS}
            />
            <BestPracticeInfoTooltip expirationMode={expirationMode} />
            {expirationMode === EXPIRATION_MODE.EXPIRES_ON_DATE && (
              <input
                type="date"
                className="expiration-date-input"
                value={expirationDate}
                min={minExpirationDate}
                onChange={(event) => onExpirationDateChange(event.target.value)}
                disabled={isProcessingInputs}
                aria-label="CrowdStrike expiration date"
              />
            )}
          </div>
          <BestPracticeExpirationNote expirationMode={expirationMode} />

          <div className="control-row control-row-column crowdstrike-description-row">
            <label className="field-label" htmlFor="crowdstrikeDescription">Description</label>
            <textarea
              id="crowdstrikeDescription"
              className="ioc-textarea crowdstrike-description"
              value={crowdStrikeDescription}
              onChange={(event) => onCrowdStrikeDescriptionChange(event.target.value)}
              placeholder="Optional description applied to every exported row"
              disabled={isProcessingInputs}
            />
          </div>

          <div className="control-row control-row-column crowdstrike-domain-export-row">
            <div className="crowdstrike-domain-export-header">
              <label className="field-label" htmlFor="crowdstrikeDomainExportToggle">
                Include domains in CrowdStrike export
              </label>
              <button
                id="crowdstrikeDomainExportToggle"
                type="button"
                role="switch"
                aria-checked={includeDomainsInCrowdStrikeExport}
                className={`crowdstrike-domain-export-toggle${includeDomainsInCrowdStrikeExport ? ' enabled' : ''}`}
                onClick={() => onIncludeDomainsInCrowdStrikeExportChange(!includeDomainsInCrowdStrikeExport)}
                disabled={isProcessingInputs}
              >
                {includeDomainsInCrowdStrikeExport ? 'ON' : 'OFF'}
              </button>
            </div>
            <p className="muted crowdstrike-domain-export-note">
              Domains are excluded by default. Enable this option only when domain indicators should also be imported into CrowdStrike.
            </p>
          </div>

          <div className="info-message crowdstrike-eligibility-note" role="status" aria-live="polite">
            <p className="crowdstrike-eligibility-note-title">
              <Icon name="info" className="inline-icon" /> NOTE
            </p>
            <p className="crowdstrike-eligibility-note-body">
              Only IPv4, MD5, and SHA256 indicators are eligible for the CrowdStrike monitoring/blocking CSV.
            </p>
            <p className="crowdstrike-eligibility-note-body">
              Other detected indicator types remain available under Detected Indicators and are included in the Advanced Event Search query, but they will not appear in the CSV export.
            </p>
          </div>
        </>
      )}

        {!showDefenderControls && (
          <p className="muted workflow-note">CrowdStrike workflow selected. Defender-specific outputs are hidden.</p>
        )}
      </div>

      <input
        ref={uploadRef}
        type="file"
        accept=".csv,.txt,.xlsx"
        multiple
        onChange={onFilePicked}
        className="hidden-input"
        disabled={backendActionsDisabled}
      />
    </section>
  )
}

export default ControlPanel
