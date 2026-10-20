import json
import subprocess
import sys

from backend.review_models import ToolFinding


def check_python(code: str) -> list[ToolFinding]:
    command = [
        sys.executable,
        "-m",
        "ruff",
        "check",
        "--isolated",
        "--no-cache",
        "--ignore-noqa",
        "--output-format",
        "json",
        "--target-version",
        "py313",
        "--select",
        "E9,F,B",
        "--stdin-filename",
        "submission.py",
        "-",
    ]

    try:
        completed = subprocess.run(
            command,
            input=code,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=10,
            check=False,
        )
    except subprocess.TimeoutExpired as error:
        raise RuntimeError(
            "Python analysis exceeded its time limit."
        ) from error
    except OSError as error:
        raise RuntimeError(
            "Could not start the Python analysis tool."
        ) from error

    # Ruff returns 1 when it finds issues; that is not a tool failure.
    if completed.returncode not in {0, 1}:
        raise RuntimeError(
            "Ruff could not complete analysis. "
            "Check that Ruff is installed in the backend environment."
        )

    try:
        diagnostics = json.loads(completed.stdout)
    except ValueError as error:
        raise RuntimeError(
            "Ruff returned an unreadable analysis result."
        ) from error

    if not isinstance(diagnostics, list):
        raise RuntimeError("Ruff returned an unexpected result.")

    findings = []

    for diagnostic in diagnostics:
        if not isinstance(diagnostic, dict):
            raise RuntimeError("Ruff returned an invalid diagnostic.")

        location = diagnostic.get("location") or {}
        rule = diagnostic.get("code") or "syntax-error"
        message = diagnostic.get("message")

        if not isinstance(message, str):
            raise RuntimeError("Ruff returned a diagnostic without a message.")

        line = location.get("row")
        column = location.get("column")

        if not isinstance(line, int) or line < 1:
            line = None

        if not isinstance(column, int) or column < 1:
            column = None

        # Severity is our application's classification.
        # An unused import is less urgent than an undefined variable.
        severity = "medium"

        if rule in {"F401", "F811", "F841"}:
            severity = "low"

        findings.append(
            ToolFinding(
                source="Ruff",
                rule=rule,
                severity=severity,
                line=line,
                column=column,
                message=message,
            )
        )

    return findings