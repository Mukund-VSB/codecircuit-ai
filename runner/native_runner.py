from runner.hosted_runner import remote_enabled, run_remote
import json
import time
from pathlib import Path

import docker
from docker.errors import APIError, DockerException, ImageNotFound


IMAGE = "localcodeai-native:1"


def run_native(language: str, code: str, stdin: str = "") -> dict:
    if remote_enabled():
        return run_remote(language, code, stdin)

    if language not in {"c", "cpp"}:
        raise ValueError("Only C and C++ are supported by this runner.")

    supervisor = Path(__file__).with_name(
        "native_supervisor.py"
    ).read_text(encoding="utf-8")

    client = None
    container = None

    try:
        client = docker.from_env(timeout=20)
        client.images.get(IMAGE)

        container = client.containers.create(
            image=IMAGE,
            command=["python3", "-I", "-B", "-c", supervisor],
            environment={
                "LOCALCODEAI_PAYLOAD": json.dumps({
                    "language": language,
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
            mem_limit="512m",
            memswap_limit="512m",
            nano_cpus=1_000_000_000,
            pids_limit=64,
            tmpfs={
                "/workspace": (
                    "rw,exec,nosuid,nodev,size=64m,"
                    "uid=65534,gid=65534,mode=700"
                ),
                "/tmp": (
                    "rw,noexec,nosuid,nodev,size=32m,mode=1777"
                ),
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
        deadline = time.monotonic() + 30

        while True:
            container.reload()

            if container.status in {"exited", "dead"}:
                break

            if time.monotonic() >= deadline:
                container.kill()

                return {
                    "status": "timeout",
                    "stage": "container",
                    "exit_code": None,
                    "stdout": "",
                    "stderr": "Container exceeded its overall time limit.",
                    "output_limited": False,
                    "compiler_output": "",
                }

            time.sleep(0.1)

        container.reload()
        state = container.attrs.get("State", {})

        if state.get("OOMKilled"):
            return {
                "status": "memory_limit",
                "stage": "container",
                "exit_code": state.get("ExitCode"),
                "stdout": "",
                "stderr": "Container exceeded its memory limit.",
                "output_limited": False,
                "compiler_output": "",
            }

        raw = container.logs(
            stdout=True,
            stderr=False,
        ).decode("utf-8", errors="replace")

        try:
            result = json.loads(raw)

            if not isinstance(result, dict):
                raise ValueError("Invalid runner response")

            required_fields = {
                "status",
                "stage",
                "exit_code",
                "stdout",
                "stderr",
                "output_limited",
                "compiler_output",
            }

            if not required_fields.issubset(result):
                raise ValueError("Incomplete runner response")

        except (ValueError, TypeError) as error:
            raise RuntimeError(
                "The C/C++ supervisor did not return a valid result."
            ) from error

        return result

    except ImageNotFound as error:
        raise RuntimeError(
            "C/C++ image missing. Build localcodeai-native:1 first."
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