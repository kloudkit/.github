---
description: "Every TestShed command-line option, with its default."
---

# Command-Line Options

Every option TestShed adds to pytest.
Paths are relative to the directory of your pytest config file.
More images are declared in `pyproject.toml` *(see [Images](../guide/images#more-images))*.

| Option                       | Default                                 | Description                                                         |
| ---------------------------- | --------------------------------------- | ------------------------------------------------------------------- |
| `--shed`, `--no-shed`        | off                                     | Enable TestShed; `--no-shed` turns off a `--shed` set in `addopts`. |
| `--shed-image IMAGE`         | none, required                          | Image with a tag or digest *(e.g. `ghcr.io/acme/app:tests`)*.       |
| `--shed-pull-policy POLICY`  | `missing`                               | `missing`, `always`, `never` or `build` *(see [Images](../guide/images#pull-policies))*. |
| `--shed-build-context DIR`   | the pytest config's directory           | Build context for `build` and the `missing` fallback.               |
| `--shed-dockerfile FILE`     | `Dockerfile`                            | Dockerfile, relative to the build context.                          |
| `--shed-build-target STAGE`  | none                                    | Dockerfile stage to build.                                          |
| `--shed-build-arg KEY[=VAL]` | none, repeatable                        | Build argument; a bare `KEY` takes its value from the environment.  |
| `--shed-src-dir DIR`         | `src`                                   | Source directory, for `project_root`.                               |
| `--shed-stubs-dir DIR`       | `tests/stubs`                           | Where relative `@shed_volumes` sources resolve.                     |
| `--shed-skip-bootstrap`      | off                                     | Skip the image and network, for tests that start no containers.     |
| `--shed-container-logs`      | off                                     | Print container logs when a command or probe fails a test.          |
