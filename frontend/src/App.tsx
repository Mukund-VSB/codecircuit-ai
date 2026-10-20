import { useState } from 'react'
import Compiler from './Compiler'
import AIWriter from './AIWriter'
import Reviewer from './Reviewer'
import Practice from './Practice'
import type { CompilerTransfer, Language } from './workspaceTypes'
import './App.css'

type Page =
  | 'Home'
  | 'Compiler'
  | 'AI Writer'
  | 'Reviewer'
  | 'Practice'
  | 'Settings'

const tools: {
  page: Page
  icon: string
  description: string
  label: string
}[] = [
  {
    page: 'Compiler',
    icon: '</>',
    description: 'Write and run C, C++, Java, and Python in one workspace.',
    label: 'Open compiler',
  },
  {
    page: 'AI Writer',
    icon: '✦',
    description: 'Turn your instructions into code with your local AI model.',
    label: 'Start writing',
  },
  {
    page: 'Reviewer',
    icon: '✓',
    description: 'Find potential issues and understand how your code works.',
    label: 'Review code',
  },
  {
    page: 'Practice',
    icon: '◎',
    description: 'Solve coding questions and learn from test results.',
    label: 'Explore practice',
  },
]

const pages: Page[] = [
  'Home',
  'Compiler',
  'AI Writer',
  'Reviewer',
  'Practice',
  'Settings',
]

function App() {
  const [page, setPage] = useState<Page>('Home')
  const [compilerOpened, setCompilerOpened] = useState(false)
  const [writerOpened, setWriterOpened] = useState(false)
  const [reviewerOpened, setReviewerOpened] = useState(false)
  const [practiceOpened, setPracticeOpened] = useState(false)
  const [transfer, setTransfer] = useState<CompilerTransfer | null>(null)

  function navigate(nextPage: Page) {
    if (nextPage === 'Compiler') {
      setCompilerOpened(true)
    }

    if (nextPage === 'AI Writer') {
      setWriterOpened(true)
    }

    if (nextPage === 'Reviewer') {
      setReviewerOpened(true)
    }

    if (nextPage === 'Practice') {
      setPracticeOpened(true)
    }

    setPage(nextPage)
  }

  function openInCompiler(language: Language, code: string) {
    setTransfer({
      id: crypto.randomUUID(),
      language,
      code,
    })

    navigate('Compiler')
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a
          className="brand"
          href="#home"
          onClick={(event) => {
            event.preventDefault()
            navigate('Home')
          }}
        >
          <span className="brand-mark">L</span>
          <span>
            LocalCode<span className="brand-accent">AI</span>
          </span>
        </a>

        <p className="nav-label">WORKSPACE</p>

        <nav aria-label="Main navigation">
          {pages.map((item) => (
            <button
              key={item}
              type="button"
              className={`nav-button ${page === item ? 'active' : ''}`}
              aria-current={page === item ? 'page' : undefined}
              onClick={() => navigate(item)}
            >
              <span className="nav-dot" aria-hidden="true" />
              {item}
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          <span className="local-indicator" />
          Designed for local use
          <small>One workspace. Four coding tools.</small>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <span>
            Workspace / <strong>{page}</strong>
          </span>
          <span className="version-badge">Version 0.1</span>
        </header>

        {page === 'Home' && (
          <>
            <section className="hero">
              <span className="eyebrow">
                YOUR LOCAL CODING WORKSPACE
              </span>

              <h1>
                From first idea
                <br />
                to better code.
              </h1>

              <p>
                Write, run, review, and practice—with your tools
                together in one focused workspace.
              </p>

              <button
                className="primary-button"
                type="button"
                onClick={() => navigate('Compiler')}
              >
                Open workspace <span aria-hidden="true">→</span>
              </button>

              <div
                className="language-tags"
                aria-label="Supported editor languages"
              >
                <span>C</span>
                <span>C++</span>
                <span>Java</span>
                <span>Python</span>
              </div>
            </section>

            <section
              className="tools-section"
              aria-labelledby="tools-heading"
            >
              <div className="section-heading">
                <div>
                  <h2 id="tools-heading">Your toolkit</h2>
                  <p>Choose where you want to begin.</p>
                </div>

                <span className="muted-label">04 TOOLS</span>
              </div>

              <div className="tool-grid">
                {tools.map((tool, index) => (
                  <button
                    key={tool.page}
                    type="button"
                    className="tool-card"
                    onClick={() => navigate(tool.page)}
                  >
                    <div className="card-top">
                      <span className="tool-icon" aria-hidden="true">
                        {tool.icon}
                      </span>
                      <span className="card-number">
                        0{index + 1}
                      </span>
                    </div>

                    <h3>{tool.page}</h3>
                    <p>{tool.description}</p>

                    <span className="card-link">
                      {tool.label}
                      <span aria-hidden="true">↗</span>
                    </span>
                  </button>
                ))}
              </div>
            </section>

            <div className="bottom-grid">
              <section
                className="panel"
                aria-labelledby="recent-heading"
              >
                <h2 id="recent-heading">Recent projects</h2>

                <div className="empty-state">
                  <span className="empty-icon" aria-hidden="true">
                    ⌘
                  </span>
                  <h3>A fresh start</h3>
                  <p>
                    Your saved projects will appear here once
                    storage is connected.
                  </p>
                </div>
              </section>

              <section
                className="panel"
                aria-labelledby="status-heading"
              >
                <h2 id="status-heading">Service readiness</h2>
                <p className="panel-description">
                  Live checks will be connected during backend
                  integration.
                </p>

                {[
                  'Backend API',
                  'Ollama model',
                  'Docker runner',
                ].map((service) => (
                  <div className="status-row" key={service}>
                    <span>{service}</span>
                    <span className="status-badge">
                      Not checked
                    </span>
                  </div>
                ))}
              </section>
            </div>
          </>
        )}

        {compilerOpened && (
          <div hidden={page !== 'Compiler'}>
            <Compiler
              transfer={transfer}
              onTransferHandled={() => setTransfer(null)}
            />
          </div>
        )}

        {writerOpened && (
          <div hidden={page !== 'AI Writer'}>
            <AIWriter onOpenCompiler={openInCompiler} />
          </div>
        )}

        {reviewerOpened && (
          <div hidden={page !== 'Reviewer'}>
            <Reviewer />
          </div>
        )}

        {practiceOpened && (
          <div hidden={page !== 'Practice'}>
            <Practice />
          </div>
        )}

        {page === 'Settings' && (
          <section className="placeholder-page">
            <span className="eyebrow">WORKSPACE</span>
            <h1>Settings</h1>

            <p>
              Model selection, execution limits, and service checks
              will be configured here.
            </p>

            <div className="notice">
              <h2>Screen ready for the next stage</h2>
              <p>
                Settings will be connected in an upcoming step.
              </p>
            </div>

            <button
              className="secondary-button"
              type="button"
              onClick={() => navigate('Home')}
            >
              ← Back to home
            </button>
          </section>
        )}

        <footer className="page-footer">
          LocalCodeAI
          <span>
            Built for focused learning and development.
          </span>
        </footer>
      </main>
    </div>
  )
}

export default App