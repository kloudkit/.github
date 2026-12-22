---
description: "Run commands, read files and inspect processes inside a TestShed container, and customize the container class."
---

# Inside a Container

Every container TestShed gives you, from `shed`, `docker_sidecar` or `shed_attach`, has the
same helpers: `execute` runs commands, `fs` reads files and `proc` inspects processes.

## At a Glance

- A container from any TestShed fixture.
- The image needs the tools the helpers call: a shell, `test`, `ls`, `stat`, `tr`,
  `cat` and `tail`.

## Run Commands With `execute`

`execute` runs a command through the container's shell *(`sh` by default)* and returns its
output, without the trailing newline:

```python
def test_commands(shed):
  assert shed.execute("echo hello") == "hello"
  assert shed.execute(["echo", "hello"]) == "hello"

  # A specific shell.
  shed.execute("set -o pipefail; cat /etc/os-release | head -1", shell="bash")
  shed.execute("print -r -- $ZSH_VERSION", shell="zsh -li")

  # Another user.
  assert shed.execute("whoami", user="nobody") == "nobody"
```

A list is quoted for you *(`shlex.join`)*; a string reaches the shell as written.
`shell` is a command that may carry flags: `"zsh -li"` runs a login, interactive zsh.
Without `user` or `shell`, a command runs with the `exec` defaults *(see
[Containers](./containers#suite-wide-defaults))*, else as the image's user in `sh`;
`user=None` runs it as the image's own user.
`envs`, `workdir` and `detach` go to `docker exec`.

### Write to Stdin

Pass `stdin=` *(text or bytes)* to write it to the command's stdin, which then closes, like
`subprocess.run(input=...)`:

```python
import json

def test_stdio_server(shed):
  assert shed.execute("cat", stdin="a\nb") == "a\nb"

  frames = json.dumps({"jsonrpc": "2.0", "id": 1, "method": "ping"}) + "\n"
  reply = shed.execute(["app", "serve", "--stdio"], stdin=frames)

  assert json.loads(reply.splitlines()[-1])["id"] == 1
```

A server that reads stdin to its end answers every frame, then exits.
A detached command has no stdin, so `stdin` with `detach=True` raises `ValueError`.

### When a Command Fails

A command that exits non-zero fails the test with the command's error output, without a
Python traceback.
To expect a failure, pass `check=False` and assert on the `Result`
*(see [Check the Exit Code](#check-the-exit-code))*.

With `--shed-container-logs`, the container's logs are printed when a command fails the test.

### Check the Exit Code

Pass `check=False` to get a `Result` instead of failing the test:

```python
def test_exit_code(shed):
  result = shed.execute("grep -q nope /etc/hostname", check=False)

  assert not result.ok
  assert result.exit_code == 1

  result = shed.execute("echo out; echo warn >&2", check=False)

  assert result.exit_code == 0
  assert result.stdout == "out"
  assert result.stderr == "warn"
```

`Result` holds `exit_code`, `ok`, `stdout` and `stderr`, each stream without its trailing
newline, and keeps `stderr` when the command succeeds too.
`output` joins `stdout` and `stderr` with a newline, and `failure` is the error a failed command
reports, as the failed test would show it.
A missing container still fails the test.

## Read Files With `fs`

```python
def test_files(shed):
  assert shed.fs.exists("/etc/hostname")
  assert "hostname" in shed.fs.ls("/etc")          # hidden=True includes dotfiles
  assert shed.fs.ls("/opt/ext/xml-*/server")       # globs expand

  assert "root" in shed.fs("/etc/passwd")          # same as shed.fs.text(...)
  raw = shed.fs.bytes("/etc/hostname")
  config = shed.fs.json("/app/config.json")
  manifest = shed.fs.yaml("/app/manifest.yaml")
  project = shed.fs.toml("/app/pyproject.toml")

  assert shed.fs.mode("/etc/hostname") == "644"
  assert shed.fs.owner("/etc/hostname") == "root"
  assert shed.fs.group("/etc/hostname") == "root"

  assert shed.fs.writable("/tmp")
  assert not shed.fs.writable("/etc/passwd", user="nobody")
```

Files are copied out of the container, so reading works even when the path isn't readable
by the container's default user.
`writable` asks as the command's user, or the `user=` you pass.

`exists`, `writable`, `ls`, `mode`, `owner` and `group` run a command in the container. A
glob in their path (`*`, `?`, `[0-9]`) expands there, while spaces, `$` and `'` stay quoted.
The file readers (`fs()`, `text`, `bytes`, `json`, `yaml`, `toml`) take one exact path.

## Inspect Processes With `proc`

```python
def test_processes(shed):
  assert shed.proc.running("nginx")
  assert shed.proc.pids("nginx")                   # tuple of matching PIDs

  assert "nginx" in shed.proc.cmdline("nginx")     # command line of the first match
  assert shed.proc.pids("sleep infinity", full=True)    # match the command line
  assert shed.proc.environ()["PATH"]               # environment of PID 1
  assert shed.proc.environ("node", full=True)      # environment of the first match
```

Names match the process name exactly.
The kernel cuts process names at 15 characters, so look up a long name by its first 15.
`full=True` on `pids`, `running`, `cmdline` and `environ` matches the command line instead,
its arguments joined with spaces, as `pgrep -f` does.
PIDs come lowest first.
`cmdline` and `environ` take a PID or a name, and raise `LookupError` when no process
matches the name.

## The Container Itself

- **`ip()`:** the container's address on the session's network.
- **`whoami()`:** the user commands run as.
- **`env()` / `env(name)`:** the environment commands see, as a dict, or one value
  *(`None` when unset)*.
  Unlike `proc.environ()`, which reads PID 1, it includes what the shell's profile or
  activation exports.
- **`http_status(url, *curl_args, timeout=10)`:** runs `curl` inside the container and
  returns the HTTP status, `0` when nothing answered; `timeout` is curl's `--max-time`
  *(`shed.http_status("https://app.test", "-k", "-H", "Host: app.test")`)*.
- **`wrapped`:** the underlying python-on-whales container, with its exact type.
- **`name`, `id`, `logs()`, …:** anything else is passed to the underlying
  [python-on-whales](https://gabrieldemarmiesse.github.io/python-on-whales/) container.

## Custom Container Classes

Subclass `Container` to add your own methods, and set it as `container_class` *(per call, or
in `shed_container_defaults`)*:

```python
from kloudkit.testshed import Container

class AppContainer(Container):
  def version(self):
    return self.execute(["app", "--version"])
```

The user and shell commands run with are set in the `exec` defaults, not on the class
*(see [Containers](./containers#suite-wide-defaults))*.

## Next Steps

- [Readiness Probes](./readiness-probes): make sure the container is ready before you use it.
- [Containers](./containers#suite-wide-defaults): set the `exec` defaults and a container
  class for the whole suite.
