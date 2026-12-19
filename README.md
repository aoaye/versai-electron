# temp-scaffold

An Electron application with React and TypeScript

## Recommended IDE Setup

- [VSCode](https://code.visualstudio.com/) + [ESLint](https://marketplace.visualstudio.com/items?itemName=dbaeumer.vscode-eslint) + [Prettier](https://marketplace.visualstudio.com/items?itemName=esbenp.prettier-vscode)

## Project Setup

### Install

```bash
$ npm install
```

The bundled scripture search model runs on the CPU. On Linux, the default install skips the additional ONNX CUDA download. To request the CUDA 12 provider, run `ONNXRUNTIME_NODE_INSTALL_CUDA=v12 npm install`. To verify the bundled model offline, run `node scripts/verify-bundled-embeddings.mjs`.

### Development

```bash
$ npm run dev
```

### Build

```bash
# For windows
$ npm run build:win

# For macOS
$ npm run build:mac

# For Linux
$ npm run build:linux
```

## Operator manual

Open [the standalone operator manual](docs/operator-manual/index.html) in a browser to search workflows offline. In VersAI, choose **Help › Operator help** for the same instructions and shortcuts to the controls.

See the [non-AI desktop roadmap](docs/non-ai-roadmap.md) for existing tickets, competitor workflows and proposed priorities.

Review the [proposed web architecture](docs/web-architecture.md) and [service plan ownership](docs/service-plan-architecture.md).
