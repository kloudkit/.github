---
description: "Wait until a TestShed container is ready with HTTP, log and shell probes, set suite-wide defaults and adjust timeouts."
---

# Readiness Probes

A probe holds a test back until its container is ready, so the test doesn't race the
container's startup.
If the container isn't ready in time, the test fails with what the probe waited for.

## At a Glance

- Probes are imported from `kloudkit.testshed`.
- Probes run inside the container: `HttpProbe` needs `curl` in the image, or another command.

## Built-In Probes

```python
from kloudkit.testshed import HttpProbe, LogProbe, ShellProbe

# An HTTP endpoint answers.
HttpProbe("localhost:3000/health", timeout=30.0)

# A regex matches the container's output.
LogProbe(r"ready to accept connections", timeout=30.0)

# A command exits 0.
ShellProbe("pg_isready -U postgres", timeout=30.0)
```

- **`HttpProbe`:** runs `curl <url>` inside the container.
  Any HTTP status counts; use `command="curl -f"` to require a success status.
  Set `command` to use another client *(`HttpProbe("http://127.0.0.1", command="wget -qO-")`)*.
- **`LogProbe`:** searches the container's logs for its pattern.
- **`ShellProbe`:** runs its command *(a string or a list)* through the container's shell,
  like `execute`.

Each probe retries every 100 ms, for up to `timeout` seconds *(keyword-only, 30 by default)*.
An attempt that hangs runs past `timeout`, so bound a command that can hang *(`curl -m 5`)*.

## Use a Probe

Pass a probe wherever a container starts:

```python
from kloudkit.testshed import HttpProbe, ShellProbe, shed_config

@shed_config(probe=HttpProbe("localhost:8080/healthz"))
def test_app(shed):
  ...


def test_db(docker_sidecar):
  docker_sidecar(
    "postgres:16",
    envs={"POSTGRES_PASSWORD": "x"},
    probe=ShellProbe("pg_isready -U postgres"),
  )
```

For every `shed` container, set `probe` in `shed_container_defaults` *(see
[Containers](./containers#suite-wide-defaults))*.

## Override the Default Probe

A probe passed to a test replaces the default one entirely: nothing carries over from it.
`probe=None` starts the container with no probe.

To wait longer without restating the probe, pass only `timeout`:

```python
@shed_config(timeout=90.0)
def test_slow_boot(shed):
  ...
```

## Wait Mid-Test

`wait()` runs the container's own probe again, with the same retries, timeout and early
failure when the container exits. Pass another probe to wait for it instead; it uses its own
`timeout` unless you pass `timeout=`:

```python
from kloudkit.testshed import LogProbe, ShellProbe

def test_restart(shed):
  shed.execute("service app restart")
  shed.wait()                                            # the probe it started with

  shed.wait(timeout=90)                                  # own probe, longer

  shed.execute("app reindex &")
  shed.wait(ShellProbe("test -e /tmp/indexed"), timeout=60)
  shed.wait(LogProbe(r"reindex done"))
```

`wait` also takes any function with no arguments, and retries it until it returns something
truthy, which `wait` returns; an exception counts as not ready yet.
It waits 30 seconds unless you pass `timeout=`:

```python
pid = shed.wait(lambda: shed.proc.pids("dockerd"), timeout=30)
```

On timeout, the test fails with the last attempt in its message.
Pass `message=` to say what didn't happen, so a test with several waits shows which one
timed out:

```python
shed.wait(lambda: shed.fs.exists("/tmp/done"), message="The job never finished")
```

```text
The job never finished within 30.0s
Last attempt: False
```

A container started without a probe *(or attached with `shed_attach`)* needs a probe or a
function passed in.

## Write Your Own

Subclass `Probe` with a `check` that raises until the container is ready, and a
`failure_message` for the timeout:

```python
from dataclasses import dataclass

from kloudkit.testshed import Probe

@dataclass(slots=True)
class FileProbe(Probe):
  path: str = "/tmp/ready"

  def check(self, container):
    if not container.fs.exists(self.path):
      raise FileNotFoundError(self.path)

  @property
  def failure_message(self):
    return f"{self.path} did not appear"
```

TestShed adds the timeout to the message *(`within 30.0s`)*.
Inside `check`, run commands with `check=False` and raise when the `Result` isn't `ok`
*(`raise RuntimeError(result.failure)`)*: a plain `execute` fails the test on the first failed
attempt instead of retrying.

## When a Probe Times Out

The test fails with what the probe waited for and the error of its last attempt:

```text
URL [localhost:3000/health] was not reachable within 30.0s
Last attempt: sh: 1: curl: not found
```

Run with `--shed-container-logs` to see the container's logs as well.

If the container exits before the probe passes, the test fails at once instead of waiting
out the timeout, with the exit code and the last 20 lines of the container's logs:

```text
Container exited with code 1 while waiting: URL [localhost:3000/health] was not reachable
--- last 20 lines of its logs ---
Error: listen EADDRINUSE: address already in use :::3000
```

## Next Steps

- [Containers](./containers#suite-wide-defaults): set a default probe for the whole suite.
- [Cleanup and Parallel Runs](./cleanup): container logs on failure.
