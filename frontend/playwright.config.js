import { defineConfig, devices } from '@playwright/test'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const backendDir = path.resolve(__dirname, '..', 'backend')

// Prefer this repo's local backend venv Python if one exists (the normal Windows dev setup -
// see backend/.venv and scripts/dev.ps1); otherwise fall back to whatever `python` resolves to
// on PATH (e.g. a CI runner that already ran `pip install -r requirements.txt` into its own
// environment, where no venv activation step is needed).
function resolveBackendPython() {
  const windowsVenvPython = path.join(backendDir, '.venv', 'Scripts', 'python.exe')
  const posixVenvPython = path.join(backendDir, '.venv', 'bin', 'python')

  if (existsSync(windowsVenvPython)) {
    return windowsVenvPython
  }
  if (existsSync(posixVenvPython)) {
    return posixVenvPython
  }
  return 'python'
}

const backendPython = resolveBackendPython()

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['html', { open: 'never' }], ['github']] : 'html',
  use: {
    baseURL: 'http://localhost:5173',
    trace: 'on-first-retry',
  },
  // Chromium only for now, per the small-smoke-suite scope - see README for why Firefox/WebKit
  // were deliberately not added yet.
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  // Backend origin (localhost:8000) and frontend port (5173) both must match the backend's
  // hardcoded CORS allowlist in backend/app/main.py, or the app will report itself as
  // disconnected. reuseExistingServer lets `npm run test:e2e` reuse servers you already have
  // running locally instead of erroring on a port conflict; CI always starts clean.
  webServer: [
    {
      command: `"${backendPython}" -m uvicorn app.main:app --port 8000`,
      cwd: backendDir,
      url: 'http://localhost:8000/',
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
    },
    {
      command: 'npm run dev -- --port 5173 --strictPort',
      cwd: __dirname,
      url: 'http://localhost:5173/',
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
    },
  ],
})
