from runner.hosted_runner import batch
from backend.practice_models import (
    PracticeResult,
    PracticeSubmission,
    TestOutcome,
)
from backend.practice_questions import get_question, get_tests
from runner.java_runner import run_java
from runner.native_runner import run_native
from runner.python_runner import run_python


EXECUTION_FAILURES = {
    "compile_error",
    "runtime_error",
    "timeout",
    "output_limit",
    "memory_limit",
}


def normalize_output(text: str) -> str:
    # Ignore trailing spaces on each line and extra final blank lines.
    # Preserve leading spaces, internal blank lines, and letter case.
    lines = [line.rstrip() for line in text.splitlines()]

    while lines and lines[-1] == "":
        lines.pop()

    return "\n".join(lines)


def execute_solution(language: str, code: str, stdin: str) -> dict:
    if language == "python":
        return run_python(code, stdin)

    if language == "java":
        return run_java(code, stdin)

    if language in {"c", "cpp"}:
        return run_native(language, code, stdin)

    raise ValueError("Unsupported language.")


def evaluate_submission(
    submission: PracticeSubmission,
) -> PracticeResult:
    question = get_question(submission.question_id)

    if question is None:
        raise ValueError("Question not found.")

    if submission.language not in question.supported_languages:
        raise ValueError("This language is unavailable for the question.")

    if not submission.code.strip():
        raise ValueError("Enter a solution before submitting.")

    tests = get_tests(
        submission.question_id,
        samples_only=submission.mode == "samples",
    )

    if not tests:
        raise RuntimeError("No tests are configured for this question.")

    outcomes = []
    passed = 0

    with batch(len(tests)):
        for number, test in enumerate(tests, start=1):
            # Each test runs in a fresh container.
            # Infrastructure errors propagate rather than becoming wrong answers.
            execution = execute_solution(
                submission.language,
                submission.code,
                test.stdin,
            )

            status = execution.get("status")

            if status == "completed":
                if execution.get("exit_code") != 0:
                    raise RuntimeError(
                        "The runner returned an inconsistent execution result."
                    )

                stdout = execution.get("stdout")

                if not isinstance(stdout, str):
                    raise RuntimeError(
                        "The runner returned invalid program output."
                    )

                if normalize_output(stdout) == normalize_output(
                    test.expected_output
                ):
                    verdict = "accepted"
                    passed += 1
                else:
                    verdict = "wrong_answer"

            elif status in EXECUTION_FAILURES:
                verdict = status

            else:
                raise RuntimeError(
                    "The runner returned an unknown execution status."
                )

            outcomes.append(
                TestOutcome(
                    number=number,
                    verdict=verdict,
                    sample=test.sample,
                )
            )

    overall_verdict = next(
        (
            outcome.verdict
            for outcome in outcomes
            if outcome.verdict != "accepted"
        ),
        "accepted",
    )

    percentage = round(passed * 100 / len(tests), 2)

    if overall_verdict == "accepted":
        if submission.mode == "samples":
            feedback = (
                "All sample tests passed. Submit your solution "
                "to run the complete test set."
            )
        else:
            feedback = (
                "All configured tests passed. This establishes "
                "success on this test set, not proof of correctness "
                "for every possible input."
            )
    else:
        feedback = (
            f"{passed} of {len(tests)} tests passed. "
            "Check the problem requirements, input handling, "
            "edge cases, and execution limits."
        )

    feedback += (
        " Comparison ignores trailing spaces and final blank lines; "
        "leading spaces and letter case must match."
    )

    return PracticeResult(
        question_id=submission.question_id,
        language=submission.language,
        mode=submission.mode,
        verdict=overall_verdict,
        passed_tests=passed,
        total_tests=len(tests),
        passed_percentage=percentage,
        tests=outcomes,
        feedback=feedback,
    )