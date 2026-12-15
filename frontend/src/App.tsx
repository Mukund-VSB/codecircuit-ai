import { useContext } from 'react'
import { AccountContext } from './accountContext'
import { lazy, Suspense, useRef, useState } from 'react'
import ServiceReadiness from './ServiceReadiness'
import RecentProjects from './RecentProjects'
import ProjectImportPanel from './ProjectImportPanel'
import { getProject } from './projectApi'
import type { CompilerTransfer, Language } from './workspaceTypes'
import ToolBoundary from './ToolBoundary'
import './App.css'
import './workbench.css'

const Compiler = lazy(() => import('./Compiler'))
const AIWriter = lazy(() => import('./AIWriter'))
const Reviewer = lazy(() => import('./Reviewer'))
const Practice = lazy(() => import('./Practice'))
const PersonalAI = lazy(() => import('./PersonalAI'))
const QuestionBuilder = lazy(() => import('./QuestionBuilder'))
const Settings = lazy(() => import('./Settings'))

type Page =
  | 'Home'
  | 'Compiler'
  | 'AI Writer'
  | 'Reviewer'
  | 'Practice'
  | 'Personal AI'
  | 'Question Builder'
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
    description: 'Turn your instructions into code with your AI model.',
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
  { page: 'Personal AI', icon: 'AI', description: 'Talk through ideas, study, plan, and write with AI.', label: 'Start chatting' },
]

const pages: Page[] = [
  'Home',
  'Compiler',
  'AI Writer',
  'Reviewer',
  'Practice',
  'Personal AI',
  'Question Builder',
  'Settings',
]

function App() {
  const account = useContext(AccountContext)
  const isAdmin = account?.user.role === 'admin'
  const [page, setPage] = useState<Page>('Home')
  const [compilerOpened, setCompilerOpened] = useState(false)
  const [writerOpened, setWriterOpened] = useState(false)
  const [reviewerOpened, setReviewerOpened] = useState(false)
  const [practiceOpened, setPracticeOpened] = useState(false)
  const [chatOpened, setChatOpened] = useState(false)
  const [builderOpened, setBuilderOpened] = useState(false)
  const [questionLibraryVersion, setQuestionLibraryVersion] = useState(0)
  const [transfer, setTransfer] = useState<CompilerTransfer | null>(null)
  const [loadingProject, setLoadingProject] = useState(false)
  const [projectError, setProjectError] = useState('')
  const [projectListVersion, setProjectListVersion] = useState(0)

  const navigationVersion = useRef(0)
  const projectRequestInProgress = useRef(false)

  function navigate(nextPage: Page) {
    navigationVersion.current += 1

    if (nextPage === 'Compiler') setCompilerOpened(true)
    if (nextPage === 'AI Writer') setWriterOpened(true)
    if (nextPage === 'Reviewer') setReviewerOpened(true)
    if (nextPage === 'Practice') setPracticeOpened(true)
    if (nextPage === 'Personal AI') setChatOpened(true)
    if (nextPage === 'Question Builder') setBuilderOpened(true)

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

  async function openSavedProject(id: string) {
    if (projectRequestInProgress.current) {
      return
    }

    projectRequestInProgress.current = true
    setLoadingProject(true)
    setProjectError('')

    const startedAtNavigation = navigationVersion.current

    try {
      const project = await getProject(id)

      if (navigationVersion.current !== startedAtNavigation) {
        return
      }

      setTransfer({
        id: crypto.randomUUID(),
        language: project.language,
        code: project.code,
        stdin: project.stdin,
        project: {
          id: project.id,
          name: project.name,
          version: project.version,
        },
      })

      navigate('Compiler')
    } catch (caught: unknown) {
      if (navigationVersion.current === startedAtNavigation) {
        setProjectError(
          caught instanceof Error
            ? caught.message
            : 'Could not open the saved project.',
        )
      }
    } finally {
      projectRequestInProgress.current = false
      setLoadingProject(false)
    }
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a
          className="brand"
          href="#home"
          aria-label="CodeCircuit.AI home"
          onClick={(event) => {
            event.preventDefault()
            navigate('Home')
          }}
          style={{ gap: 8, fontSize: 17 }}
        >
          <span
            className="brand-mark"
            style={{ flexShrink: 0 }}
            aria-hidden="true"
          >
            C
          </span>
          <span>
            CodeCircuit<span className="brand-accent">.AI</span>
          </span>
        </a>

        <p className="nav-label">WORKSPACE</p>

        <nav aria-label="Main navigation">
          {pages.filter(item => item !== 'Question Builder' || isAdmin).map((item) => (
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
          Your coding workspace
          <small>Write. Run. Review. Improve.</small>
        </div>
      </aside>

      <main className="main-content">
        <ToolBoundary>

        <header className="topbar">
          <span>
            Workspace / <strong>{page}</strong>
          </span>
          <span className="version-badge">Version 1.0</span>
        </header>

        {page === 'Home' && (
          <>
            <section className="hero">
              <span className="eyebrow">
                CODECIRCUIT.AI · LOCAL AI CODING WORKSPACE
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
                <span className="muted-label">{String(tools.length).padStart(2, '0')} TOOLS</span>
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

            {loadingProject && (
              <p role="status" className="panel-description">
                Loading the saved project…
              </p>
            )}

            {projectError && (
              <p role="alert" style={{ color: 'var(--error)', lineHeight: 1.8 }}>
                {projectError}
              </p>
            )}

            <div className="bottom-grid">
              <RecentProjects
                key={projectListVersion}
                onOpenProject={
                  loadingProject
                    ? undefined
                    : (id) => void openSavedProject(id)
                }
              />
              <ServiceReadiness />
            </div>

            <ProjectImportPanel
              onImported={() => {
                setProjectError('')
                setProjectListVersion((previous) => previous + 1)
              }}
            />
          </>
        )}

        {compilerOpened && (
          <div hidden={page !== 'Compiler'}>
            <Suspense fallback={<p role="status" className="panel-description">Loading tool…</p>}>
            <Compiler
              transfer={transfer}
              onTransferHandled={() => setTransfer(null)}
            />
            </Suspense>
          </div>
        )}

        {writerOpened && (
          <div hidden={page !== 'AI Writer'}>
            <Suspense fallback={<p role="status" className="panel-description">Loading tool…</p>}>
            <AIWriter onOpenCompiler={openInCompiler} />
            </Suspense>
          </div>
        )}

        {reviewerOpened && (
          <div hidden={page !== 'Reviewer'}>
            <Suspense fallback={<p role="status" className="panel-description">Loading tool…</p>}>
            <Reviewer />
            </Suspense>
          </div>
        )}

        {practiceOpened && (
          <div hidden={page !== 'Practice'}>
            <Suspense fallback={<p role="status" className="panel-description">Loading tool…</p>}>
            <Practice libraryVersion={questionLibraryVersion} />
            </Suspense>
          </div>
        )}

        {chatOpened && (
          <div hidden={page !== 'Personal AI'}>
            <Suspense fallback={<p role="status">Loading Personal AI...</p>}>
              <PersonalAI active={page === 'Personal AI'} />
            </Suspense>
          </div>
        )}

        {builderOpened && isAdmin && <div hidden={page !== 'Question Builder'}>
          <Suspense fallback={<p role="status">Loading question builder...</p>}>
            <QuestionBuilder onPublished={() => setQuestionLibraryVersion((value) => value + 1)} />
          </Suspense>
        </div>}
        {page === 'Settings' && (
          <Suspense fallback={<p role="status" className="panel-description">Loading settings…</p>}>
            <Settings />
          </Suspense>
        )}

        <footer className="page-footer">
          CodeCircuit.AI
          <span>Write. Run. Review. Improve.</span>
        </footer>
        </ToolBoundary>
      </main>
    </div>
  )
}

export default App