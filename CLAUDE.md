# IOC Workbench — Claude Code Instructions

## Project Context

IOC Workbench is a production-ready security analyst utility designed to reduce the manual work involved in processing customer-submitted Indicators of Compromise.

The application is already functional and has been tested extensively.

Do not treat this project as a redesign-from-scratch exercise.

The primary goal is to identify high-value UI/UX improvements while preserving the workflow, functionality, information density, and professional SOC-tool character of the application.

## Technology

Frontend:

* React
* Vite
* JavaScript (JSX)
* Tailwind CSS
* Radix UI components

Backend:

* FastAPI
* Python

## Primary Users

The primary user is a SOC analyst processing IOC block/hunting requests.

The UI should optimize for:

* speed
* clarity
* low cognitive load
* immediate feedback
* high information density without visual clutter
* reliable keyboard and mouse interaction
* minimal unnecessary animation

This is an operational cybersecurity tool, not a consumer landing page.

## Design Philosophy

Use the installed Apple Design/HIG and UI/UX skills as principles, not as visual templates.

Do NOT attempt to make the application look like an iPhone, macOS app, or apple.com.

Apply relevant principles such as:

* strong visual hierarchy
* predictable interaction
* clear feedback
* deliberate spacing
* polished micro-interactions
* motion with purpose
* accessibility
* readable typography
* obvious affordances
* consistent component behavior

Prefer restraint over decoration.

## Existing Design

Preserve the application's existing identity unless there is a clear UX reason to change it.

Avoid:

* gratuitous glassmorphism
* excessive blur
* oversized whitespace
* marketing-style layouts
* dramatic animations
* excessive rounded cards
* redesigning components solely because another style looks more fashionable
* reducing useful information density

## Workflow Safety

Before modifying code:

1. Inspect the project structure.
2. Read the relevant components and styles.
3. Understand the complete IOC processing workflow.
4. Run the existing frontend tests/build if available.
5. Produce an audit report.
6. Do NOT modify files until explicitly instructed to implement approved changes.

When suggesting changes, classify each one as:

* Critical UX issue
* High-value improvement
* Minor polish
* Personal/style preference

Do not present subjective visual preferences as objective UX problems.

## Review Areas

Pay particular attention to:

* visual hierarchy
* spacing consistency
* typography
* button states
* hover / active / disabled states
* dropdown behavior
* scrolling behavior
* focus states
* keyboard accessibility
* form clarity
* error states
* success feedback
* loading feedback
* copy-to-clipboard feedback
* responsive behavior
* animation timing
* layout shift
* interaction latency
* accessibility
* contrast
* information density
* consistency between IOC workflows
* discoverability of export functionality

## Existing Behavior Is Intentional Until Proven Otherwise

Do not remove or significantly change existing functionality merely because an alternative design pattern exists.

If an existing behavior looks unusual, investigate why it exists before recommending its removal.

## Implementation Rules

When eventually implementing approved improvements:

* make small, isolated changes
* avoid unnecessary dependencies
* reuse existing components
* preserve existing business logic
* do not alter backend behavior unless required
* avoid broad refactors unless clearly justified
* run relevant tests after changes
* report exactly which files were modified
* report any regression risk

The desired result is:

"The same IOC Workbench, but noticeably more polished."

Not a different product.
