import { formatDateTime } from './dateFormat.ts'
import type { Language } from './workspaceTypes'

export type Severity = 'high' | 'medium' | 'low'

export type ToolFinding = {
  source: string
  rule: string
  severity: Severity
  line: number | null
  column: number | null
  message: string
}

export type AIFinding = {
  title: string
  severity: Severity
  line: number | null
  explanation: string
  suggestion: string
}

export type ReviewExecution = { status: string; stage: string; exit_code: number | null; stdout: string; stderr: string; compiler_output: string; output_limited: boolean }

export type ReviewResult = {
  language: Language
  summary: string
  program_flow: string[]
  tool_findings: ToolFinding[]
  ai_suggestions: AIFinding[]
  checks_performed: string[]
  limitations: string[]
  executed: boolean
  run_requested?: boolean
  execution?: ReviewExecution | null
}

export type SavedReview = {
  code: string
  intendedBehavior: string
  stdin?: string
  reviewedAt?: string
  result: ReviewResult
}


export type ReviewReport = {
  application: 'CodeCircuit.AI'; kind: 'code-review-report'; version: 1;
  exported_at: string; reviewed_at: string | null; language: Language;
  intended_behavior: string; differs_from_current_editor: boolean; source_included: boolean;
  source_code?: string; stdin?: string; result: ReviewResult;
}
export function makeReviewReport(snapshot: SavedReview, includeSource: boolean, outdated: boolean, exportedAt: string): ReviewReport {
  return {
    application: 'CodeCircuit.AI', kind: 'code-review-report', version: 1,
    exported_at: exportedAt, reviewed_at: snapshot.reviewedAt ?? null,
    language: snapshot.result.language, intended_behavior: snapshot.intendedBehavior,
    differs_from_current_editor: outdated, source_included: includeSource,
    ...(includeSource ? { source_code: snapshot.code, ...(snapshot.stdin !== undefined ? { stdin: snapshot.stdin } : {}) } : {}),
    result: snapshot.result,
  }
}
export function reviewReportText(report: ReviewReport): string {
  const result = report.result
  const lines = [
    'CodeCircuit.AI - Code Review Report', '==================================',
    `Language: ${report.language}`, `Exported at: ${formatDateTime(report.exported_at)}`,
    `Review completed at: ${report.reviewed_at ? formatDateTime(report.reviewed_at) : 'Not recorded for this earlier review'}`,
    `Differs from current editor at export: ${report.differs_from_current_editor ? 'Yes' : 'No'}`,
    'This report describes the saved submission, not later editor changes.',
    `Reviewed source and input included: ${report.source_included ? 'Yes' : 'No'}`,
    '', 'INTENDED BEHAVIOR', report.intended_behavior || '(not supplied)',
    '', 'AI SUMMARY', result.summary, '', 'PROGRAM FLOW (AI EXPLANATION)',
    ...(result.program_flow.length ? result.program_flow.map((step, index) => `${index + 1}. ${step}`) : ['(unavailable)']),
    '', 'AUTOMATED TOOL FINDINGS',
  ]
  if (!result.tool_findings.length) lines.push('No findings returned. See checks performed; this does not establish correctness.')
  for (const finding of result.tool_findings) lines.push(
    `${finding.source} / ${finding.rule} | ${finding.severity} | line ${finding.line ?? 'unspecified'}, column ${finding.column ?? 'unspecified'}`,
    finding.message, '')
  lines.push('', 'AI SUGGESTIONS (VERIFY BEFORE APPLYING)')
  if (!result.ai_suggestions.length) lines.push('(none returned; not proof of correctness)')
  for (const finding of result.ai_suggestions) lines.push(
    `${finding.title} | estimated severity ${finding.severity} | line ${finding.line ?? 'unspecified'}`,
    finding.explanation, `Suggestion: ${finding.suggestion}`, '')
  lines.push('', 'EXECUTION OBSERVATIONS', `Run requested: ${result.run_requested ? 'Yes' : 'No'}`,
    `Confirmed program execution: ${result.executed ? 'Yes' : 'Not confirmed'}`)
  if (result.execution) {
    const execution = result.execution
    lines.push(`Status: ${execution.status} | stage: ${execution.stage} | exit code: ${execution.exit_code ?? 'unavailable'}`,
      `Output limit reached: ${execution.output_limited ? 'Yes' : 'No'}`,
      '', 'Standard output:', execution.stdout || '(empty)', '', 'Standard error:', execution.stderr || '(empty)',
      '', 'Compiler diagnostics:', execution.compiler_output || '(empty)')
  } else lines.push(result.run_requested ? 'Execution was unavailable. See limitations.' : 'Source-only review; no run was requested.')
  lines.push('', 'CHECKS PERFORMED', ...result.checks_performed.map((check) => `- ${check}`),
    '', 'LIMITATIONS', ...result.limitations.map((limitation) => `- ${limitation}`))
  if (report.source_included) lines.push('', 'REVIEWED SOURCE (SAVED SUBMISSION)', report.source_code ?? '',
    '', 'STANDARD INPUT (SAVED SUBMISSION)', report.stdin ?? '(not recorded; no execution input stored)')
  lines.push('', 'End of report. AI statements are not guarantees of correctness.')
  return lines.join('\n') + '\n'
}
