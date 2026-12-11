# Expanded transcription development corpus, v2

The byte-for-byte recovered manifest identifies 1,151 distinct 16 kHz PCM WAV clips
(136.24 minutes). Each row contains its relative audio path, SHA-256, source, license,
reference transcript, language and cohort. Speaker, session, passage and recording-pair
identifiers are retained where supplied. The corpus contains public development material.
The source attribution and license for each excerpt are recorded in its manifest row.

| Source | Clips |
| --- | ---: |
| [FLEURS](https://huggingface.co/datasets/google/fleurs) | 313 |
| [AMI Meeting Corpus](https://groups.inf.ed.ac.uk/ami/corpus/) | 260 |
| [LibriSpeech](https://www.openslr.org/12) | 224 |
| [Berean Standard Bible audio](https://bereanbible.com/audio/) | 201 |
| [ASCEND](https://huggingface.co/datasets/CAiRE/ASCEND) | 121 |
| [MINDS-14](https://huggingface.co/datasets/PolyAI/minds14) | 32 |

The Expansion drive holds the portable audio archive in `VersAI-benchmark-corpora/`.
It contains the 1,151 manifest WAVs plus the manifest at their original relative paths.
The larger original workstation archive also contains models and experiment results.

With this directory as the working directory, verify the archive digest and restore
into a new directory. The script checks each extracted file against the pinned manifest
before publishing the restored directory. Python 3.11.4 or newer is required.

```sh
archive_dir=/run/media/agbodesi-imoagene/Expansion/VersAI-benchmark-corpora
sha256sum --check <(sed "s|  |  $archive_dir/|" archive.sha256)
python3 archive.py restore /path/to/new-corpus "$archive_dir/transcription-expanded-v2.audio.tar.gz"
python3 archive.py verify /path/to/new-corpus
```

A restore into an empty staging directory passed for all 1,151 clips on 2026-12-11.
To make a new portable copy from a verified corpus, run
`python3 archive.py pack /path/to/corpus /path/to/new-archive.tar.gz`.
Freshly packed gzip files may have different archive hashes. Each audio hash is pinned.

## Historical transcription coverage

Across 43 saved benchmark reports with matching per-clip IDs, 555 distinct IDs appear
in at least one experiment and 596 have no matching result. Some experiments use processed
variants under the same ID. The largest single report ran the desktop Low Power and Balanced
profiles, the RTX hybrid and Nemotron on the same 244 English clips. Low Power and Balanced
had 11.90% and 16.17% word-weighted WER, respectively, on that subset.
The 1,151-clip figure previously reported was file validation. The saved results do not
establish corpus-wide WER. A language-appropriate full baseline would include 705 English
clips, 325 other monolingual clips, and 121 English–Mandarin code-switch clips.
