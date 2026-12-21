---
description: "Get a shared or dedicated container per test, configure it with markers and defaults, start it on demand, or attach one that's already running."
see:
  - name: Fixtures and Markers
    link: /reference/fixtures
---

# Containers

The `shed` fixture gives a test a running container of the shed image.
Tests that don't change anything share one container; markers give a test its own.

## At a Glance

- TestShed enabled with `--shed` and an image *(see [Getting Started](./getting-started))*.
- Markers are imported from `kloudkit.testshed`.

## Shared and Dedicated Containers

By default, `shed` returns one container shared by the whole session *(`shed_default`)*, so
it starts once and tests stay fast.

A test with any TestShed marker gets its own container instead, removed when the test ends.
Use `@shed_mutable()` for a test that changes the container *(writes files, installs
packages)* but needs no other setting:

```python
from kloudkit.testshed import shed_mutable

@shed_mutable()
def test_install_package(shed):
  shed.execute("apt-get install -y curl")

  assert "curl" in shed.execute("which curl")
```

## Configure With Markers

| Marker                    | Effect                                                                     |
| ------------------------- | -------------------------------------------------------------------------- |
| `@shed_env(**envs)`       | Set environment variables.                                                 |
| `@shed_volumes(*mounts)`  | Mount files: `(source, dest)` tuples or volume objects.                    |
| `@shed_config(**kwargs)`  | Pass any other argument to the container *(`publish`, `command`, `probe`, …)*. |
| `@shed_mutable()`         | Give the test its own container, without other settings.                   |

```python
from kloudkit.testshed import shed_config, shed_env

@shed_config(publish=[(8080, 80)])
@shed_env(MY_ENV_VAR="hello")
def test_configured_app(shed):
  assert shed.execute("echo $MY_ENV_VAR") == "hello"
```

`@shed_config` arguments go to the container's `run` call, so anything `docker run` takes
works there *(`publish`, `command`, `entrypoint`, `user`, `networks`, …)*.

Markers work on a class or a module too *(`pytestmark`)*, and combine with the test's own.
`envs` merge, the nearest level winning for the same key, and `volumes` add up; for every
other setting, the nearest level wins.

### Volumes

Every mount is read-only.
A relative source resolves against the stubs directory *(`tests/stubs`, or
`--shed-stubs-dir`)*:

```python
from kloudkit.testshed import InlineVolume, RemoteVolume, shed_volumes

@shed_volumes(
  ("nginx.conf", "/etc/nginx/nginx.conf"),
  InlineVolume("/app/config.txt", "any content you want", mode=0o644),
  RemoteVolume("/app/config.json", "https://api.example.com/config.json"),
)
def test_with_files(shed):
  ...
```

- **`InlineVolume(path, content, mode=0o644)`:** mounts a file with the given text or bytes.
- **`RemoteVolume(path, url, mode=0o644)`:** downloads the URL before the container starts,
  and mounts the result.
  It also takes `method`, `allow_redirects`, `raise_for_status` and `request_options`
  *(passed to `requests`)*.
  The download times out after 60 seconds; `request_options={"timeout": …}` changes that.

## Suite-Wide Defaults

Override `shed_container_defaults` in your `conftest.py` to set what every `shed` container
starts with:

```python
import pytest

from kloudkit.testshed import HttpProbe

@pytest.fixture(scope="session")
def shed_container_defaults():
  return {
    "exec": {"user": "app", "shell": "bash"},
    "probe": HttpProbe("localhost:3000/health"),
  }
```

Markers are applied on top of the defaults, key by key.
`envs` and `volumes` are the exception: a dedicated container takes them from its markers
alone, so default `envs` and `volumes` reach only the shared container.
`exec` sets the user and shell every command runs with *(see
[Inside a Container](./inside-a-container#run-commands-with-execute))*.
`container_class` adds your own methods to every container *(see
[Inside a Container](./inside-a-container#custom-container-classes))*.

## Start on Demand With `shed_deferred`

`shed_deferred` is a function that starts the container when you call it, for setup that has
to happen first, or for several containers in one test:

```python
from kloudkit.testshed import shed_env

@shed_env(APP_PORT="3000")
def test_deferred(shed_deferred):
  # Nothing is running yet.
  container = shed_deferred(envs={"DEBUG": "true"})

  assert container.execute("echo $DEBUG") == "true"
  assert container.execute("echo $APP_PORT") == "3000"


def test_replicas(shed_deferred):
  primary = shed_deferred(envs={"ROLE": "primary"})
  replica = shed_deferred(envs={"ROLE": "replica"})
```

Call arguments merge with the markers:

- **`envs`:** merged, call values win.
- **`volumes`:** added after the marker's volumes.
- **Anything else:** replaces the `@shed_config` value of the same name.

## Attach a Running Container

`shed_attach` brings in a container you started yourself, such as a database from a compose
file:

```python
def test_against_running_db(shed, shed_attach):
  db = shed_attach("my-postgres")

  assert db.execute("pg_isready")
  assert shed.execute(["getent", "hosts", db.name])
```

The container joins the session's network for the test, so `shed` containers reach it by
name, and leaves it when the test ends.
TestShed never stops or removes it.
It must already be running, and can't be used with `--shed-skip-bootstrap`.
It's always a plain `Container`: the `exec` and `container_class` defaults don't apply.

## Other Images With `docker_sidecar`

`docker_sidecar` starts a container from any image, on the session's network:

```python
def test_with_nginx(docker_sidecar):
  nginx = docker_sidecar("nginx:latest", publish=[(8080, 80)])

  assert nginx.ip()
```

It takes the same arguments as `@shed_config`, and ignores `shed_container_defaults`.
The container is removed when the test ends; `docker_module_sidecar` and
`docker_session_sidecar` keep it for the module or the session.
With `detach=False`, the container runs to completion and the call returns its output, as
`execute` does: a non-zero exit fails the test, and `check=False` returns a `Result` instead
*(see [Inside a Container](./inside-a-container#check-the-exit-code))*.

## Run Without Internet

`offline=True` starts a container on the session's internal network instead of its usual one.
Containers there reach each other, by `ip()` or by alias, and nothing else:

```python
import pytest

from kloudkit.testshed import HttpProbe, shed_config


@pytest.fixture(scope="module")
def registry(docker_module_sidecar):
  return docker_module_sidecar(
    "registry:3",
    offline=True,
    network_aliases=["registry.internal"],
    probe=HttpProbe("localhost:5000/v2/", command="wget -qO-"),
  )


@shed_config(offline=True)
def test_pulls_from_the_local_registry(shed, registry):
  shed.execute("app pull registry.internal:5000/base")
```

Every sidecar fixture, `shed_factory`, `shed_deferred` and `@shed_config` take it.
The network *(`<session>-offline`)* is created the first time a test asks for it, so suites
that never do pay nothing.
Ports an offline container publishes aren't reachable from the host: drive it from another
container on the network, or with `execute`.
`offline` can't be combined with `networks`.

## Next Steps

- [Inside a Container](./inside-a-container): what you can do with the container you get.
- [Readiness Probes](./readiness-probes): wait until it's ready.
- [Fixtures and Markers](../reference/fixtures): every fixture and its scope.
