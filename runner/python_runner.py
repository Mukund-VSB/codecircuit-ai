from runner.hosted_runner import remote_enabled, run_remote
import json
import time

import docker
from docker.errors import APIError, DockerException, ImageNotFound


SUPERVISOR = r"""
import json
import os
import resource
import subprocess
import sys

payload = json.loads(os.environ["LOCALCODEAI_PAYLOAD"])


def restrict_output():
    resource.setrlimit(resource.RLIMIT_FSIZE, (65536, 65536))
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))


os.chdir("/workspace")

with open("main.py", "w", encoding="utf-8") as file:
    file.write(payload["code"])

with open("input.txt", "w", encoding="utf-8") as file:
    file.write(payload["stdin"])

status = "completed"
exit_code = None

with open("input.txt", "rb") as source:
    with open("stdout.txt", "wb") as stdout:
        with open("stderr.txt", "wb") as stderr:
            process = subprocess.Popen(
                [sys.executable, "-I", "-B", "main.py"],
                stdin=source,
                stdout=stdout,
                stderr=stderr,
                preexec_fn=restrict_output,
                env={
                    "PATH": "/usr/local/bin:/usr/bin:/bin",
                    "HOME": "/workspace",
                    "PYTHONIOENCODING": "utf-8",
                },
            )

            try:
                exit_code = process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                status = "timeout"
                process.kill()
                process.wait()


def read_output(filename):
    with open(filename, "rb") as file:
        return file.read(65536).decode("utf-8", errors="replace")


output_limited = (
    os.path.getsize("stdout.txt") >= 65536
    or os.path.getsize("stderr.txt") >= 65536
)

if output_limited and status != "timeout":
    status = "output_limit"
elif status == "completed" and exit_code != 0:
    status = "runtime_error"

print(json.dumps({
    "status": status,
    "exit_code": exit_code,
    "stdout": read_output("stdout.txt"),
    "stderr": read_output("stderr.txt"),
    "output_limited": output_limited,
}))
"""


def run_python(code: str, stdin: str = "") -> dict:
    if remote_enabled():
        return run_remote("python", code, stdin)

    client = None
    container = None

    try:
        client = docker.from_env(timeout=20)
        client.images.get("python:3.13-slim")

        container = client.containers.create(
            image="python:3.13-slim",
            command=["python", "-I", "-B", "-c", SUPERVISOR],
            environment={
                "LOCALCODEAI_PAYLOAD": json.dumps({
                    "code": code,
                    "stdin": stdin,
                }),
            },
            user="65534:65534",
            working_dir="/workspace",
            network_disabled=True,
            read_only=True,
            cap_drop=["ALL"],
            security_opt=["no-new-privileges:true"],
            mem_limit="256m",
            memswap_limit="256m",
            nano_cpus=1_000_000_000,
            pids_limit=32,
            tmpfs={
                "/workspace": (
                    "rw,noexec,nosuid,nodev,size=16m,"
                    "uid=65534,gid=65534,mode=700"
                ),
                "/tmp": "rw,noexec,nosuid,nodev,size=8m,mode=1777",
            },
            log_config=docker.types.LogConfig(
                type="local",
                config={
                    "max-size": "1m",
                    "max-file": "1",
                    "compress": "false",
                },
            ),
        )

        container.start()
        deadline = time.monotonic() + 15

        while True:
            container.reload()

            if container.status in {"exited", "dead"}:
                break

            if time.monotonic() >= deadline:
                container.kill()

                return {
                    "status": "timeout",
                    "exit_code": None,
                    "stdout": "",
                    "stderr": "Container exceeded its overall time limit.",
                    "output_limited": False,
                }

            time.sleep(0.1)

        container.reload()
        state = container.attrs.get("State", {})

        if state.get("OOMKilled"):
            return {
                "status": "memory_limit",
                "exit_code": state.get("ExitCode"),
                "stdout": "",
                "stderr": "Program exceeded the container memory limit.",
                "output_limited": False,
            }

        raw = container.logs(
            stdout=True,
            stderr=False,
        ).decode("utf-8", errors="replace")

        try:
            result = json.loads(raw)

            if not isinstance(result, dict) or "status" not in result:
                raise ValueError("Invalid runner response")

        except (ValueError, TypeError) as error:
            raise RuntimeError(
                "The execution container did not return a valid result."
            ) from error

        return result

    except ImageNotFound as error:
        raise RuntimeError(
            "Python image missing. Run: docker pull python:3.13-slim"
        ) from error

    except APIError as error:
        raise RuntimeError(
            f"Docker rejected the execution request: {error.explanation}"
        ) from error

    except DockerException as error:
        raise RuntimeError(
            "Could not communicate with Docker. "
            "Check Docker Desktop is running."
        ) from error

    finally:
        if container is not None:
            try:
                container.remove(force=True)
            except DockerException:
                pass

        if client is not None:
            client.close()