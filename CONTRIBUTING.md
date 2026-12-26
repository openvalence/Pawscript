# Contributing

Questions, ideas and scripts to talk about go to the [Discord](https://discord.gg/ETq8u4Wm5k). Problems go to the [issues](https://github.com/openvalence/Pawscript/issues). Pawscript is for adults only, and so is taking part.

## Report a bug

1. In Pawscript, press **Help > Copy bug report**. It copies the version, the Windows version, the graphics card and the last errors. It holds no file names, paths or project names.
2. Open a [new issue](https://github.com/openvalence/Pawscript/issues/new/choose) and paste it.
3. Say what you did, what you expected and what happened.

Issues are public. Do not attach explicit pictures or videos, and check a screenshot for names and folders before you post it.

A security problem is reported in private. See [SECURITY.md](SECURITY.md).

## Change the code

This repository gets the source of each release as one commit. Development happens in a separate repository, so a pull request is carried over by hand and comes back with a later release.

1. For anything larger than a small fix, open an issue first and say what you want to change.
2. Set up the build with [docs/BUILDING.md](docs/BUILDING.md).
3. Read [src/ARCHITECTURE.md](src/ARCHITECTURE.md) for the program and [trackers/README.md](trackers/README.md) for the tracker.
4. Make the smallest change that does the job. Add one test that fails without it.
5. Run the tests: `npm run check`, `cargo test` in `src-tauri/`, and `uv run --project trackers pytest trackers/tests -m "not gpu"`.
6. Open the pull request and say what you tried by hand.

What helps a change get in:

- No new dependency, unless the issue settled on it.
- Settings stay. A new one has a default that suits most people.
- Projects from released versions still open and play the same. [docs/project-compat.md](docs/project-compat.md) has the rule.
- Text in the interface follows [docs/copy.md](docs/copy.md).
- Test clips are generated. No footage goes into the repository.

## Change the guide

The guide is in [docs/guide](docs/guide/README.md). It uses short sentences and no first person, and names every control as the program shows it.

## License

Pawscript is licensed under the [GPL-3.0-or-later](LICENSE), and so is what you contribute. The file format specifications in `docs/formats/` are CC BY 4.0. Name the source and the license of anything you did not write.
