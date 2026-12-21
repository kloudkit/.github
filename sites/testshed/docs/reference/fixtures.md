---
description: "Every fixture and marker TestShed registers, with its scope and what it returns."
---

# Fixtures and Markers

TestShed registers these fixtures whenever `--shed` is set, with no import or `conftest.py`
needed.
Markers are imported from `kloudkit.testshed` when you apply them.

## Containers

| Fixture                  | Scope    | Returns                                                                       |
| ------------------------ | -------- | ----------------------------------------------------------------------------- |
| `shed`                   | function | The shared container, or a dedicated one when the test has markers.           |
| `shed_deferred`          | function | `shed_deferred(envs=…, volumes=…, **kwargs)`: starts a container when called. |
| `shed_attach`            | function | `shed_attach(name_or_id)`: wraps a running container you manage in a plain `Container`. |
| `shed_default`           | session  | The shared container `shed` returns without markers.                          |
| `shed_factory`           | function | Starts a shed container with the defaults merged in; behind `shed`.           |
| `docker_sidecar`         | function | `docker_sidecar(image, **kwargs)`: starts a container from any image or name. |
| `docker_module_sidecar`  | module   | Same as `docker_sidecar`, removed after the module.                           |
| `docker_session_sidecar` | session  | Same as `docker_sidecar`, removed after the session.                          |
| `playwright_browser`     | session  | A Playwright `Browser` connected to Chromium in a container, with clipboard permissions. |

## Settings and Paths

| Fixture                   | Scope    | Returns                                                                     |
| ------------------------- | -------- | --------------------------------------------------------------------------- |
| `shed_container_defaults` | session  | `{}`; override it to set defaults for every `shed` container.               |
| `shed_image`              | session  | The shed image, as given to `--shed-image`.                                 |
| `shed_images`             | session  | Every image by name, `shed` included, as `{name: reference}`.               |
| `shed_state`              | session  | The session's resolved settings: image, images, network, labels and paths.  |
| `project_root`            | session  | The source directory, as an absolute path *(`--shed-src-dir`)*.             |
| `downloader`              | function | `downloader(url, output)`: downloads into `tmp_path`, returns the `Path`.   |

`downloader` also takes `method`, `allow_redirects`, `raise_for_status` and
`request_options` *(passed to `requests`)*.
It times out after 60 seconds; `request_options={"timeout": …}` changes that.

## Container Arguments

`docker_sidecar`, `shed_deferred` and `@shed_config` take any argument of python-on-whales'
`docker.run`, plus:

| Argument          | Description                                                                |
| ----------------- | -------------------------------------------------------------------------- |
| `probe`           | A readiness probe to wait for; `None` for none.                            |
| `timeout`         | Seconds to wait for the probe, keeping its other fields.                   |
| `container_class` | The `Container` subclass to wrap the container in.                         |
| `volumes`         | `(source, dest)` tuples or volume objects, mounted read-only.              |
| `networks`        | Networks to join instead of the session's network.                         |
| `offline`         | `True` joins only the session's internal network, which has no internet; not with `networks`. |
| `detach`          | `False` runs the container to completion and returns its output; a non-zero exit fails the test *(`shed_deferred`, `shed_factory` and sidecars)*. |
| `check`           | With `detach=False`, `False` returns a `Result` instead of failing the test. |

`shed_container_defaults` also takes `exec`, the `user` and `shell` every command runs with.

## Markers

| Marker                   | Effect                                                            |
| ------------------------ | ----------------------------------------------------------------- |
| `@shed_env(**envs)`      | Set environment variables.                                        |
| `@shed_volumes(*mounts)` | Mount `(source, dest)` tuples or volume objects, read-only.       |
| `@shed_config(**kwargs)` | Pass container arguments *(see above)*.                           |
| `@shed_mutable()`        | Give the test its own container, without other settings.          |

They all set one pytest marker, `shed`, registered on every run, so `--no-shed` works with
`--strict-markers`.
Markers on a module *(`pytestmark`)*, a class and the test combine: `envs` merge, the nearest
level winning for the same key, `volumes` add up, and every other setting comes from the
nearest level.
