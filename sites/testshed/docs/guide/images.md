---
description: "How TestShed gets the images your tests run against: the shed image, its pull policies and build options, and more images declared by name."
---

# Images

Every `shed` container runs the shed image, set once for the whole session.
TestShed gets it before the first test, pulling or building it as the pull policy says.
More images, used as-is or built on top of it, are declared by name in `pyproject.toml`.

## At a Glance

- `--shed-image` is required, with a tag or digest *(`ghcr.io/acme/app:tests`)*.
- `--shed-pull-policy` decides how it's acquired, and defaults to `missing`.
- `[tool.testshed.images.<name>]` declares more images, which tests use by name.

## Tags and Digests

`--shed-image` takes the full reference, as `docker run` does:

```sh
pytest --shed --shed-image=ghcr.io/acme/app:pr-563
pytest --shed --shed-image=ghcr.io/acme/app@sha256:9f86d0…
```

A reference without a tag or digest is an error, since Docker would read it as `latest`.
A registry with a port works *(`localhost:5000/app:tests`)*.

The `shed_image` fixture holds it, for tests that start their own containers from the same
image.

## Pull Policies

`--shed-pull-policy` uses Compose's words:

- **`missing`:** use the local image if it exists; otherwise pull it, and build it if the
  pull fails *(default)*.
- **`build`:** always build; the build cache keeps an unchanged image fast.
- **`never`:** use the local image, and stop the session if it doesn't exist.
- **`always`:** pull on every run.

Use `build` while you change the image, and `never` in CI after a separate build step.

## Building

Builds run `docker build` with `--pull` and without provenance attestations, so base images
are always fresh and a pushed image is a single manifest; the result is tagged as the shed
image:

```sh
pytest --shed --shed-image=my-test-image:tests --shed-pull-policy=build
```

The build context is the directory of your pytest config, and the Dockerfile is `Dockerfile`
in it.
Change either, pick a stage, or pass build arguments:

```sh
pytest --shed --shed-image=my-test-image:tests --shed-pull-policy=build \
  --shed-build-context=docker --shed-dockerfile=app.dockerfile \
  --shed-build-target=runtime --shed-build-arg=APP_VERSION=0.0.0-tests \
  --shed-build-arg=NPM_TOKEN
```

`--shed-build-context` is relative to the directory of your pytest config, and
`--shed-dockerfile` to the build context.
A bare `--shed-build-arg KEY` takes its value from the environment, which keeps tokens out of
`addopts`.

## More Images

Declare other images in `[tool.testshed.images.<name>]` of the `pyproject.toml` next to your
pytest config file.
A project configured in `pytest.ini` adds a `pyproject.toml` holding only this table.

An entry is one of two kinds:

- **`image`:** used as-is; `docker run` pulls it if it's missing.
- **`build`:** built before the first test of every session, so it's never stale; the build
  cache keeps that fast. `from` names the image it builds on *(`shed`, or another name)*,
  passed to the build as the `BASE_IMAGE` argument.

```toml
# The shed image plus test-only files.
[tool.testshed.images.app-test]
from = "shed"
build = { context = "tests", dockerfile = "docker/app-test.dockerfile" }

# An upstream image with a seed; its Dockerfile says FROM postgres:17.2.
[tool.testshed.images.db]
build = { context = "tests/docker/db", dockerfile = "db.dockerfile", args = { SEED_FILE = "seed.sql" } }

# A whole stub service, from one stage of its Dockerfile.
[tool.testshed.images.mock.build]
context = "tests/mock"
dockerfile = "docker/mock.dockerfile"
target = "server"
args = { WIREMOCK_VERSION = "3.9.1" }

# An upstream image, used as-is.
[tool.testshed.images.cache]
image = "redis:7.4"
```

```dockerfile
# tests/docker/app-test.dockerfile
ARG BASE_IMAGE
FROM ${BASE_IMAGE}
COPY stubs/certs/test-ca.crt /usr/local/share/ca-certificates/test-ca.crt
COPY stubs/VERSION /app/VERSION
```

`ARG BASE_IMAGE` comes before the first `FROM`.

### Keys

| Key                | Default                       | Description                                                   |
| ------------------ | ----------------------------- | ------------------------------------------------------------- |
| `image`            | none                          | An image used as-is, with a tag or digest.                    |
| `from`             | none                          | `shed` or another name, passed as `BASE_IMAGE`; needs `build`. |
| `build`            | none                          | A path *(the context)*, or a table with the keys below.       |
| `build.context`    | the `pyproject.toml` folder   | Build context, relative to `pyproject.toml`.                  |
| `build.dockerfile` | `Dockerfile`                  | Dockerfile, relative to the build context.                    |
| `build.target`     | none                          | Dockerfile stage to build.                                    |
| `build.args`       | none                          | Build arguments; strings only *(quote `"true"`)*.             |

An entry sets `image` or `build`, not both.
`from` may name an entry anywhere in the table; a cycle is an error.
Names are lowercase, `shed` is reserved, and an unknown key stops the session, so a typo
never goes unnoticed.
`--shed-build-arg` applies to the shed image only, and `BASE_IMAGE` can't be set in `args`.

### Using Them

A name works wherever an image goes:

```python
@pytest.fixture(scope="session")
def shed_container_defaults():
  return {"image": "app-test"}  # every shed container runs the overlay


@shed_config(image="db")  # one test's dedicated container
def test_migrations(shed): ...


def test_cache(docker_sidecar):
  docker_sidecar("cache", probe=LogProbe("Ready to accept connections"))
```

An `image` from `shed_container_defaults` or `@shed_config` keeps the other defaults, such as
the probe, so it suits images built on the shed image.
`shed_images` maps every name, `shed` included, to its reference.
A declared name wins over a Docker Hub image of the same name.

Built images are tagged `testshed/<name>:<hash of the project folder>` and kept between
sessions, so the next build reuses the cache.
Under pytest-xdist the controller acquires every image once, before the workers start.

## Skipping Docker

`--shed-skip-bootstrap` skips the images and the network, for a run of tests that don't start
containers *(a unit test subset, say)*.
TestShed's fixtures are still registered, and names still resolve, but containers can't start
without the network.
`--collect-only`, `--help`, `--fixtures` and `--markers` skip the images and the network on
their own, since they run no tests.

`--no-shed` goes further, for a run that doesn't use TestShed at all *(`pytest --no-shed
tests/unit`)*: it turns off a `--shed` set in `addopts`, so nothing is validated, no fixture is
registered and Docker isn't even imported.
Without `--shed`, an installed TestShed adds only its command-line options and the `shed`
marker, so tests that carry TestShed markers still collect under `--strict-markers`.

## Next Steps

- [Containers](./containers): run the image in your tests.
- [Command-Line Options](../reference/options): every flag and its default.
