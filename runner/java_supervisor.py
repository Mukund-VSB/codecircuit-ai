import json
import os
import resource
import signal
import subprocess


OUTPUT_LIMIT = 65536
COMPILE_TIMEOUT = 15
RUN_TIMEOUT = 5
JAVA_HOME = "/opt/java/openjdk"


def set_limits(file_limit):
    resource.setrlimit(
        resource.RLIMIT_FSIZE,
        (file_limit, file_limit),
    )
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))


def run_process(command, prefix, timeout, file_limit, input_file=None):
    stdout_path = f"{prefix}.stdout"
    stderr_path = f"{prefix}.stderr"
    timed_out = False

    with open(stdout_path, "wb") as stdout:
        with open(stderr_path, "wb") as stderr:
            process = subprocess.Popen(
                command,
                stdin=(
                    input_file
                    if input_file is not None
                    else subprocess.DEVNULL
                ),
                stdout=stdout,
                stderr=stderr,
                start_new_session=True,
                preexec_fn=lambda: set_limits(file_limit),
                env={
                    "PATH": f"{JAVA_HOME}/bin:/usr/bin:/bin",
                    "JAVA_HOME": JAVA_HOME,
                    "HOME": "/workspace",
                    "TMPDIR": "/tmp",
                    "LANG": "C.UTF-8",
                },
            )

            try:
                process.wait(timeout=timeout)
            except subprocess.TimeoutExpired:
                timed_out = True
            finally:
                try:
                    os.killpg(process.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass

                process.wait()

    def read_file(path):
        with open(path, "rb") as file:
            return file.read(OUTPUT_LIMIT).decode(
                "utf-8",
                errors="replace",
            )

    return {
        "exit_code": process.returncode,
        "stdout": read_file(stdout_path),
        "stderr": read_file(stderr_path),
        "timed_out": timed_out,
        "output_limited": (
            os.path.getsize(stdout_path) >= OUTPUT_LIMIT
            or os.path.getsize(stderr_path) >= OUTPUT_LIMIT
        ),
    }


def main():
    payload = json.loads(os.environ["LOCALCODEAI_PAYLOAD"])
    os.chdir("/workspace")

    with open("Main.java", "w", encoding="utf-8") as file:
        file.write(payload["code"])

    with open("input.txt", "w", encoding="utf-8") as file:
        file.write(payload.get("stdin", ""))

    compilation = run_process(
        [
            f"{JAVA_HOME}/bin/javac",
            "-J-Xmx256m",
            "-J-XX:ActiveProcessorCount=1",
            "-J-XX:+UseSerialGC",
            "-J-XX:-UsePerfData",
            "-encoding",
            "UTF-8",
            "-d",
            "/workspace",
            "Main.java",
        ],
        prefix="compile",
        timeout=COMPILE_TIMEOUT,
        file_limit=8 * 1024 * 1024,
    )

    if compilation["timed_out"]:
        status = "timeout"
        stage = "compilation"
        result = compilation

    elif compilation["output_limited"]:
        status = "output_limit"
        stage = "compilation"
        result = compilation

    elif compilation["exit_code"] != 0:
        status = "compile_error"
        stage = "compilation"
        result = compilation

    else:
        with open("input.txt", "rb") as source:
            result = run_process(
                [
                    f"{JAVA_HOME}/bin/java",
                    "-Xms16m",
                    "-Xmx128m",
                    "-Xss512k",
                    "-XX:ActiveProcessorCount=1",
                    "-XX:+UseSerialGC",
                    "-XX:-UsePerfData",
                    "-Dfile.encoding=UTF-8",
                    "-Djava.io.tmpdir=/tmp",
                    "-cp",
                    "/workspace",
                    "Main",
                ],
                prefix="run",
                timeout=RUN_TIMEOUT,
                file_limit=OUTPUT_LIMIT,
                input_file=source,
            )

        stage = "execution"

        if result["timed_out"]:
            status = "timeout"
        elif result["output_limited"]:
            status = "output_limit"
        elif result["exit_code"] != 0:
            status = "runtime_error"
        else:
            status = "completed"

    print(json.dumps({
        "status": status,
        "stage": stage,
        "exit_code": (
            None if result["timed_out"] else result["exit_code"]
        ),
        "stdout": result["stdout"],
        "stderr": result["stderr"],
        "output_limited": result["output_limited"],
        "compiler_output": (
            compilation["stdout"] + compilation["stderr"]
        )[:OUTPUT_LIMIT],
    }))


if __name__ == "__main__":
    main()