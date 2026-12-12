import { Component } from 'react'
import type { ReactNode } from 'react'

type Props = { children: ReactNode }
type State = { failed: boolean }

export default class ToolBoundary extends Component<Props, State> {
  state: State = { failed: false }

  static getDerivedStateFromError(): State {
    return { failed: true }
  }

  render() {
    if (this.state.failed) {
      return (
        <section className="notice" role="alert">
          <h2>This screen could not load</h2>
          <p>
            Copy any visible unsaved work before reloading. Browser-saved
            drafts and database projects are not cleared by this action.
          </p>
          <button
            type="button"
            className="secondary-button"
            style={{ marginTop: 16 }}
            onClick={() => window.location.reload()}
          >
            Reload application
          </button>
        </section>
      )
    }

    return this.props.children
  }
}
