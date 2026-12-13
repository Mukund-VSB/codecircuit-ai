import test from 'node:test'
import assert from 'node:assert/strict'
import { makeReviewReport, reviewReportText } from '../src/reviewReport.ts'
const snapshot = {
  code: 'source-code-sentinel', intendedBehavior: 'Print a result', stdin: 'private-input-sentinel',
  reviewedAt: '2026-12-13T10:00:00.000Z',
  result: { language: 'python', summary: 'A variable is undefined.', program_flow: ['Print the value.'],
    tool_findings: [{ source: 'Ruff', rule: 'F821', severity: 'medium', line: 1, column: 7, message: 'Undefined name' }],
    ai_suggestions: [{ title: 'Missing variable', severity: 'high', line: 1, explanation: 'Define it first.', suggestion: 'Initialize the name.' }],
    checks_performed: ['Ruff check', 'Restricted run'], limitations: ['One run is not a full test suite.'],
    executed: true, run_requested: true, execution: { status: 'runtime_error', stage: 'execution', exit_code: 1,
      stdout: '', stderr: 'NameError: missing_name', compiler_output: '', output_limited: false } },
}
const exported = '2026-12-13T11:00:00.000Z'
test('default report omits source and stdin while retaining findings and real diagnostics', () => {
  const report = makeReviewReport(snapshot, false, false, exported)
  assert.equal('source_code' in report, false)
  assert.equal('stdin' in report, false)
  const text = reviewReportText(report)
  assert.match(text, /NameError: missing_name/)
  assert.match(text, /F821/)
  assert.match(text, /Initialize the name/)
  assert.doesNotMatch(text, /source-code-sentinel|private-input-sentinel/)
  assert.equal(report.reviewed_at, snapshot.reviewedAt)
  assert.equal(report.exported_at, exported)
})
test('explicit source option exports reviewed snapshot and flags later edits', () => {
  const report = makeReviewReport(snapshot, true, true, exported)
  assert.equal(report.source_code, snapshot.code)
  assert.equal(report.stdin, snapshot.stdin)
  assert.equal(report.differs_from_current_editor, true)
  const text = reviewReportText(report)
  assert.match(text, /Differs from current editor at export: Yes/)
  assert.match(text, /source-code-sentinel/)
  assert.match(text, /private-input-sentinel/)
})
test('earlier saved reviews retain unknown completion date and source-only status', () => {
  const { reviewedAt, stdin, ...old } = snapshot
  const report = makeReviewReport({ ...old, result: { ...old.result, executed: false, run_requested: undefined, execution: undefined } }, true, false, exported)
  assert.equal(report.reviewed_at, null)
  const text = reviewReportText(report)
  assert.match(text, /Not recorded for this earlier review/)
  assert.match(text, /Source-only review; no run was requested/)
})
test('compilation failure and limited output remain distinct from confirmed execution', () => {
  const compile = { ...snapshot, result: { ...snapshot.result, executed: false, execution: { ...snapshot.result.execution, status: 'compile_error', stage: 'compilation', output_limited: true, compiler_output: 'expected semicolon' } } }
  const text = reviewReportText(makeReviewReport(compile, false, false, exported))
  assert.match(text, /Confirmed program execution: Not confirmed/)
  assert.match(text, /Output limit reached: Yes/)
  assert.match(text, /expected semicolon/)
})
