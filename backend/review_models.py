from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


Language = Literal["python", "c", "cpp", "java"]
Severity = Literal["high", "medium", "low"]


class ReviewRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    language: Language = "python"
    code: str = Field(min_length=1, max_length=12000)
    intended_behavior: str = Field(default="", max_length=2000)
    stdin: str = Field(default="", max_length=10000)


class AIFinding(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=1, max_length=200)
    severity: Severity
    line: int | None = Field(ge=1)
    explanation: str = Field(min_length=1, max_length=1500)
    suggestion: str = Field(min_length=1, max_length=1500)


class AIReview(BaseModel):
    model_config = ConfigDict(extra="forbid")

    summary: str = Field(min_length=1, max_length=2000)
    program_flow: list[str] = Field(min_length=1, max_length=10)
    findings: list[AIFinding] = Field(max_length=10)


class ToolFinding(BaseModel):
    source: str
    rule: str
    severity: Severity
    line: int | None = None
    column: int | None = None
    message: str


class ReviewExecution(BaseModel):
    status: Literal["completed", "compile_error", "runtime_error", "timeout", "output_limit", "memory_limit"]
    stage: Literal["compilation", "execution", "container"] = "execution"
    exit_code: int | None
    stdout: str
    stderr: str
    output_limited: bool
    compiler_output: str = ""


class ReviewResult(BaseModel):
    language: Language
    summary: str
    program_flow: list[str]
    tool_findings: list[ToolFinding]
    ai_suggestions: list[AIFinding]
    checks_performed: list[str]
    limitations: list[str]
    executed: bool = False
    run_requested: bool = False
    execution: ReviewExecution | None = None