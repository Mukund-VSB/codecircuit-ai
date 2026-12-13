from dataclasses import dataclass

from backend.practice_models import (
    Example,
    PracticeQuestion,
    QuestionSummary,
)


@dataclass(frozen=True)
class TestCase:
    stdin: str
    expected_output: str
    sample: bool = False


LANGUAGES = ["python", "c", "cpp", "java"]


QUESTIONS = {
    "sum-two": PracticeQuestion(
        id="sum-two",
        title="Sum Two Integers",
        difficulty="easy",
        topic="Input and arithmetic",
        statement=(
            "Read two integers and print their sum."
        ),
        input_format=(
            "Two integers, each on a separate line."
        ),
        output_format=(
            "Print one integer: the sum of the two inputs."
        ),
        constraints=[
            "Each input is between -1,000,000 and 1,000,000.",
            "Do not print input prompts or explanatory text.",
        ],
        examples=[
            Example(
                stdin="7\n5\n",
                expected_output="12\n",
                explanation="7 + 5 = 12.",
            ),
        ],
        supported_languages=LANGUAGES,
    ),
    "even-odd": PracticeQuestion(
        id="even-odd",
        title="Even or Odd",
        difficulty="easy",
        topic="Conditions",
        statement=(
            "Read an integer. Print EVEN if it is divisible "
            "by two; otherwise print ODD."
        ),
        input_format="One integer on one line.",
        output_format="Print exactly EVEN or ODD in uppercase.",
        constraints=[
            "The input is between -1,000,000 and 1,000,000.",
            "Zero is even.",
            "Do not print input prompts or explanatory text.",
        ],
        examples=[
            Example(
                stdin="8\n",
                expected_output="EVEN\n",
                explanation="8 is divisible by two.",
            ),
            Example(
                stdin="7\n",
                expected_output="ODD\n",
                explanation="7 is not divisible by two.",
            ),
        ],
        supported_languages=LANGUAGES,
    ),
    "factorial": PracticeQuestion(
        id="factorial",
        title="Calculate a Factorial",
        difficulty="easy",
        topic="Loops",
        statement=(
            "Read a non-negative integer n and print n factorial. "
            "The factorial is the product of integers from 1 to n. "
            "By definition, 0 factorial equals 1."
        ),
        input_format="One integer n on one line.",
        output_format="Print one integer: n factorial.",
        constraints=[
            "0 <= n <= 12.",
            "The result fits in a signed 32-bit integer.",
            "Do not print input prompts or explanatory text.",
        ],
        examples=[
            Example(
                stdin="5\n",
                expected_output="120\n",
                explanation="1 × 2 × 3 × 4 × 5 = 120.",
            ),
        ],
        supported_languages=LANGUAGES,
    ),
}


# These tests stay in the backend.
# Public question responses expose only the examples above.
TEST_CASES = {
    "sum-two": [
        TestCase("7\n5\n", "12\n", sample=True),
        TestCase("0\n0\n", "0\n"),
        TestCase("-4\n9\n", "5\n"),
        TestCase("-8\n-3\n", "-11\n"),
        TestCase("1000000\n1000000\n", "2000000\n"),
    ],
    "even-odd": [
        TestCase("8\n", "EVEN\n", sample=True),
        TestCase("7\n", "ODD\n", sample=True),
        TestCase("0\n", "EVEN\n"),
        TestCase("-3\n", "ODD\n"),
        TestCase("-8\n", "EVEN\n"),
        TestCase("1000000\n", "EVEN\n"),
    ],
    "factorial": [
        TestCase("5\n", "120\n", sample=True),
        TestCase("0\n", "1\n"),
        TestCase("1\n", "1\n"),
        TestCase("3\n", "6\n"),
        TestCase("10\n", "3628800\n"),
        TestCase("12\n", "479001600\n"),
    ],
}


def list_questions() -> list[QuestionSummary]:
    from backend.question_builder import list_authored
    return [
        QuestionSummary(
            id=question.id,
            title=question.title,
            difficulty=question.difficulty,
            topic=question.topic,
        )
        for question in QUESTIONS.values()
    ] + list_authored()


def get_question(question_id: str) -> PracticeQuestion | None:
    if question_id in QUESTIONS:
        return QUESTIONS[question_id]
    from backend.question_builder import get_authored, public_question
    value = get_authored(question_id)
    return public_question(question_id, value) if value else None


def get_tests(question_id: str, samples_only: bool) -> list[TestCase]:
    tests = TEST_CASES.get(question_id)
    if tests is None:
        from backend.question_builder import get_authored
        value = get_authored(question_id)
        tests = [] if value is None else [
            *[TestCase(test.stdin, test.expected_output, sample=True) for test in value.samples],
            *[TestCase(test.stdin, test.expected_output) for test in value.hidden_tests],
        ]

    if samples_only:
        return [test for test in tests if test.sample]

    return list(tests)