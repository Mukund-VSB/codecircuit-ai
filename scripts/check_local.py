"""Non-destructive checks against a running local installation. No saved projects are changed."""
import argparse
from pathlib import Path
import sys

import httpx


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--ai", action="store_true", help="Also make two local AI requests (may take several minutes).")
    options = parser.parse_args()
    failures = []
    def check(label, action):
        try:
            action()
            print(f"PASS  {label}", flush=True)
        except Exception as error:
            failures.append(label)
            print(f"FAIL  {label}: {error}", flush=True)
    def require(condition, message):
        if not condition:
            raise AssertionError(message)
    with httpx.Client(base_url="http://127.0.0.1:8000", timeout=190, trust_env=False) as client:
        def request(method, path, **kwargs):
            response = client.request(method, path, **kwargs)
            response.raise_for_status()
            return response.json()
        def health():
            require(request("GET", "/api/health")["status"] == "ok", "Backend health is unavailable.")
        check("Backend health", health)
        def readiness():
            checks = request("GET", "/api/readiness")["checks"]
            missing = [item["label"] for item in checks if item["status"] != "ready"]
            require(not missing, "Unavailable services: " + ", ".join(missing))
        check("Docker, Ollama and model readiness", readiness)
        programs = {
            "python": 'name = input()\nprint("Hello, " + name)\n',
            "c": '#include <stdio.h>\nint main(void) { char name[30]; scanf("%29s", name); printf("Hello, %s\\n", name); return 0; }',
            "cpp": '#include <iostream>\n#include <string>\nint main() { std::string name; std::cin >> name; std::cout << "Hello, " << name << "\\n"; }',
            "java": 'import java.util.Scanner; public class Main { public static void main(String[] args) { Scanner s = new Scanner(System.in); System.out.println("Hello, " + s.nextLine()); } }',
        }
        for language, code in programs.items():
            def run(language=language, code=code):
                result = request("POST", "/api/execute", json={"language": language, "code": code, "stdin": "Demo\n"})
                require(result["status"] == "completed" and result["exit_code"] == 0 and result["stdout"].strip() == "Hello, Demo", "Execution result did not match the fixed test program.")
            check(f"{language} execution and stdin", run)
        def runtime_error():
            result = request("POST", "/api/execute", json={"language": "python", "code": "print(1 / 0)"})
            require(result["status"] == "runtime_error" and "ZeroDivisionError" in result["stderr"], "Runtime error was not reported.")
        check("Runtime error reporting", runtime_error)
        def compile_error():
            result = request("POST", "/api/execute", json={"language": "c", "code": "int main(void) { return invalid_name; }"})
            require(result["status"] == "compile_error", "Compiler error was not reported.")
        check("Compiler error reporting", compile_error)
        def timeout():
            result = request("POST", "/api/execute", json={"language": "python", "code": "while True: pass"})
            require(result["status"] == "timeout", "Run did not time out.")
        check("Five-second execution timeout", timeout)
        def practice(correct):
            code = "a = int(input())\nb = int(input())\nprint(a + b)" if correct else "print(12)"
            result = request("POST", "/api/practice/submit", json={"question_id": "sum-two", "language": "python", "code": code, "mode": "submit"})
            require(result["verdict"] == ("accepted" if correct else "wrong_answer"), "Unexpected practice verdict.")
            require(result["passed_percentage"] == (100 if correct else 20), "Unexpected test pass percentage.")
        check("Correct practice submission", lambda: practice(True))
        check("Incorrect practice submission", lambda: practice(False))
        def pdf():
            data = (Path(__file__).resolve().parent.parent / "frontend/tests/attachment-demo.pdf").read_bytes()
            result = request("POST", "/api/documents/pdf", content=data, headers={"Content-Type": "application/pdf"})
            require("aurora" in result["text"].lower(), "PDF text did not match the fixed fixture.")
        check("Local PDF extraction", pdf)
        def models():
            require(bool(request("GET", "/api/chat/models")["models"]), "No local chat models found.")
        check("Local model discovery", models)
        if options.ai:
            def generate():
                result = request("POST", "/api/generate", json={"language": "python", "prompt": "Write a short Python program that prints 42. Explain it in one sentence."})
                require(bool(result.get("code", "").strip()) and bool(result.get("explanation", "").strip()), "Empty AI code response.")
            check("Local AI code generation (generated code is not executed)", generate)
            def chat():
                result = request("POST", "/api/chat", json={"messages": [{"role": "user", "content": "Reply with one short sentence confirming you are ready to help."}]})
                require(bool(result.get("content", "").strip()) and bool(result.get("model")), "Empty local chat reply.")
            check("Personal AI reply", chat)
    print(f"\n{'FAILED' if failures else 'PASSED'}: {len(failures)} failed check(s).", flush=True)
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
