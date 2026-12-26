"""Generate an offline-transferable notebook. Run from the repository root."""
import base64
import json
from pathlib import Path
import subprocess
import zlib

root = Path("scripts/retrieval-benchmark")
output = root / "results"
output.mkdir(exist_ok=True)
runner = output / "tiers.mjs"
subprocess.run(["node_modules/.bin/esbuild", str(root / "src/tier-runner.mjs"),
                "--platform=node", "--format=esm", "--bundle", "--packages=external",
                "--outfile=" + str(runner)], check=True)
data = Path("src/main/retrieval/data")
files = {str(path): base64.b64encode(zlib.compress(path.read_bytes(), 9)).decode()
         for path in (runner, data / "queries.json", data / "pivot-corpus.json")}
candidates = list(json.loads((root / "src/tier-candidates.json").read_text()))
cells = []


def cell(kind, text):
    item = dict(cell_type=kind, source=text.splitlines(True), metadata={})
    if kind == "code":
        item.update(execution_count=None, outputs=[])
    cells.append(item)


cell("markdown", """# VersAI scripture retrieval comparison
Run all on a fresh CPU runtime. The notebook contains the benchmark and evaluation
fixtures. Keep it private. About 1.94 GB of model data downloads on the runtime.
Each model runs in a separate process with two ONNX threads. Results include
failed candidates. Download the small JSON report at the end.
""")
cell("code", """import base64, json, os, subprocess, tempfile, zlib
from pathlib import Path
os.chdir(tempfile.mkdtemp(prefix='vrs469-'))
payload = """ + repr(files) + """
for name, data in payload.items():
    path = Path(name)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(zlib.decompress(base64.b64decode(data)))
subprocess.run(['npm', 'install', '--no-audit', '--no-fund', '--onnxruntime-node-install-cuda=skip',
                'node@22', '@huggingface/transformers@3.8.1', 'onnxruntime-node@1.21.0'], check=True)
""")
cell("code", """report = Path('vrs469-results.json')
results = json.loads(report.read_text()) if report.exists() else {}
for name in """ + repr(candidates) + """:
    if 'ranks' in results.get(name, {}):
        continue
    print(name, flush=True)
    try:
        job = subprocess.run(['node_modules/.bin/node', 'scripts/retrieval-benchmark/results/tiers.mjs', name],
                             capture_output=True, text=True, timeout=1200)
        if job.returncode:
            raise RuntimeError(f'exit {job.returncode} {job.stderr[-1200:]}')
        result = json.loads(job.stdout)
        assert result['name'] == name and len(result['ranks']) == 520
        results[name] = result
        print(result['p95Ms'], 'ms p95', result['peakRssKiB'], 'KiB peak RSS')
        for language in ['en', 'es']:
            for row in result[language]:
                print(language, row['class'], row['queryCount'], round(row['recallAt5'], 4))
    except Exception as error:
        results[name] = {'error': str(error)}
        print(results[name])
    report.write_text(json.dumps(results, indent=2))
""")
cell("code", """from google.colab import files
files.download(str(report))
""")
notebook = dict(nbformat=4, nbformat_minor=4, cells=cells,
                metadata={"kernelspec": {"display_name": "Python 3", "name": "python3"}})
path = output / "VRS-469.ipynb"
path.write_text(json.dumps(notebook, indent=1))
print(path)
