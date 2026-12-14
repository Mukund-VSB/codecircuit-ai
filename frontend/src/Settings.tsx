import AIProviderNotice from './AIProviderNotice'
import ExecutionProviderNotice from './ExecutionProviderNotice'
import ServiceReadiness from './ServiceReadiness'
import CodeEditor from './CodeEditor'
import { defaultPreferences, usePreferences } from './preferences'
import type { EditorPreferences, SiteTheme } from './preferences'

const themes: { id: SiteTheme; name: string; description: string; color: string }[] = [
  { id: 'midnight', name: 'Midnight', description: 'Dark slate with a blue accent', color: '#80a0ff' },
  { id: 'forest', name: 'Forest', description: 'Dark green with a mint accent', color: '#73d8ac' },
  { id: 'daylight', name: 'Daylight', description: 'Light surfaces with a deep blue accent', color: '#2453b8' },
]

const preview = `# Your saved editor preferences apply across the workspace.
def greet(name):
    return f"Hello, {name}!"

print(greet("CodeCircuit.AI"))
`

export default function Settings() {
  const { preferences, setPreferences, storageError } = usePreferences()

  function update<K extends keyof EditorPreferences>(key: K, value: EditorPreferences[K]) {
    setPreferences((previous) => ({ ...previous, [key]: value }))
  }

  return (
    <section className="settings-page">
      <span className="eyebrow">MAKE THE WORKSPACE YOURS</span>
      <h1>Settings</h1>
      <p className="panel-description">
        Appearance and editor preferences apply immediately and are saved in this browser.
        They do not modify your code or backend execution limits.
      </p>
      {storageError && <p role="alert" className="settings-warning">{storageError}</p>}

      <section className="panel settings-section" aria-labelledby="appearance-heading">
        <h2 id="appearance-heading">Application theme</h2>
        <div className="theme-grid">
          {themes.map((theme) => (
            <button
              key={theme.id}
              type="button"
              className="theme-choice"
              aria-pressed={preferences.siteTheme === theme.id}
              onClick={() => update('siteTheme', theme.id)}
            >
              <span className="theme-swatch" style={{ background: theme.color }} aria-hidden="true" />
              <strong>{theme.name}</strong>
              <span>{theme.description}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="panel settings-section" aria-labelledby="editor-settings-heading">
        <h2 id="editor-settings-heading">Code editor</h2>
        <div className="settings-fields">
          <label htmlFor="editor-font-size">Font size
            <select id="editor-font-size" value={preferences.fontSize}
              onChange={(event) => update('fontSize', Number(event.target.value))}>
              {[12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24].map((size) =>
                <option key={size} value={size}>{size} px</option>)}
            </select>
          </label>
          <label htmlFor="editor-tab-size">Tab width
            <select id="editor-tab-size" value={preferences.tabSize}
              onChange={(event) => update('tabSize', Number(event.target.value) as 2 | 4 | 8)}>
              {[2, 4, 8].map((size) => <option key={size} value={size}>{size} spaces</option>)}
            </select>
          </label>
          <label htmlFor="editor-color-theme">Editor colors
            <select id="editor-color-theme" value={preferences.editorTheme}
              onChange={(event) => update('editorTheme', event.target.value as EditorPreferences['editorTheme'])}>
              <option value="auto">Follow application theme</option>
              <option value="vs-dark">Dark</option>
              <option value="vs">Light</option>
              <option value="hc-black">High contrast</option>
            </select>
          </label>
        </div>
        <div className="settings-toggles">
          <label><input type="checkbox" checked={preferences.wordWrap}
            onChange={(event) => update('wordWrap', event.target.checked)} />Wrap long lines</label>
          <label><input type="checkbox" checked={preferences.minimap}
            onChange={(event) => update('minimap', event.target.checked)} />Show minimap</label>
          <label><input type="checkbox" checked={preferences.lineNumbers}
            onChange={(event) => update('lineNumbers', event.target.checked)} />Show line numbers</label>
        </div>
        <h3>Live preview</h3>
        <div className="settings-preview">
          <CodeEditor height="220px" language="python" path="settings-preview.py"
            value={preview} options={{ readOnly: true, automaticLayout: true, ariaLabel: 'Editor settings preview' }} />
        </div>
        <button type="button" className="secondary-button" style={{ marginTop: 20 }}
          onClick={() => setPreferences({ ...defaultPreferences })}>
          Restore appearance defaults
        </button>
        <p className="panel-description">Restoring defaults changes only appearance settings. It does not clear drafts, reviews, or saved projects.</p>
      </section>

      <section className="panel settings-section" aria-labelledby="runtime-heading">
        <h2 id="runtime-heading">AI and execution providers</h2>
        <p className="panel-description">Provider choices are configured on the server. Hosted services use their own resource limits and may be unavailable or rate limited.</p>
        <AIProviderNotice />
        <ExecutionProviderNotice />
        <p className="panel-description">Named projects and practice attempts are stored in the backend database. Browser drafts and chats remain separate.</p>
      </section>

      <section className="panel settings-section" aria-labelledby="storage-help-heading">
        <h2 id="storage-help-heading">Storage and backups</h2>
        <p className="panel-description">Drafts and preferences belong to this browser and address. Named projects belong to the backend database. A GitHub push does not back up either store.</p>
        <p className="panel-description">Use Export under Recent projects to back up the latest saved database version. Save editor changes to the project before exporting.</p>
      </section>
      <div className="settings-section"><ServiceReadiness /></div>
    </section>
  )
}
