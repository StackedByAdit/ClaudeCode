# Jarvis

![Jarvis Code cover showing a terminal session exploring a codebase](docs/images/project-jarvis.webp)

Jarvis is a terminal AI assistant for exploring codebases. Run `mypi` from a project folder, ask a question in plain English, and follow the streamed answer as Jarvis finds files, reads code, and searches for relevant references. Jarvis supports Groq, OpenAI, and Anthropic through your own API key.

## Install

You need [Node.js 22 or newer](https://nodejs.org/en/download), npm, Git, and a provider API key. Use a supported Node.js LTS release. These commands build and install the package from the `feat/cli` branch on Windows, macOS, and Linux.

```sh
git clone --branch feat/cli https://github.com/StackedByAdit/ClaudeCode.git
cd ClaudeCode
npm ci
npm pack
npm install -g ./stackedbyadit-jarvis-cli-1.0.1.tgz
mypi --version
mypi --help
```

If you already have the `.tgz` package, start at the global install command and use the filename you received. To update a source install, pull the branch and repeat the `npm ci`, `npm pack`, and global install steps. To remove Jarvis, run `npm uninstall -g @stackedbyadit/jarvis-cli`.

## Set up a provider

Set the key for the provider you want to use. Groq is the default. Each request uses the API account tied to your key, including its model access, quotas, and charges.

| `--provider` | API key variable | Default model |
| --- | --- | --- |
| `groq` | `GROQ_API_KEY` | `qwen/qwen3.8-27b` |
| `openai` | `OPENAI_API_KEY` | `gpt-4o-mini` |
| `anthropic` | `ANTHROPIC_API_KEY` | `claude-sonnet-5` |
| `anthropic-openai` | `ANTHROPIC_API_KEY` | `claude-sonnet-5` |

Get a key from the [Groq console](https://console.groq.com/keys), [OpenAI platform](https://platform.openai.com/api-keys), or [Claude Console](https://platform.claude.com/settings/keys). For Claude, start with `anthropic`, which uses the native Messages API. `anthropic-openai` uses Anthropic’s OpenAI-compatible endpoint.

### macOS and Linux

```sh
export GROQ_API_KEY='your-key-here'
cd /path/to/your/project
mypi -p "Explain how this project starts"
```

### Windows PowerShell

```powershell
$env:GROQ_API_KEY = 'your-key-here'
Set-Location C:\path\to\your\project
mypi -p "Explain how this project starts"
```

### Set up a key file once

Create a file named `.env` outside the projects you ask Jarvis to inspect. Use the same `NAME=value` format for any of the supported provider keys.

```dotenv
GROQ_API_KEY=your-key-here
```

Run these commands once with the path to your file:

```sh
mypi --remember-key-file /path/to/.env
mypi -p "Explain how this project starts"
```

Jarvis remembers the absolute path in your user configuration and reads the file on future runs, including from other folders and new terminals. It stores only the path. Run the setup command again if you move the file, or run `mypi --forget-key-file` to remove the saved path without deleting the file.

Use `mypi --key-file /path/to/.env -p "Explain how this project starts"` to choose a different file for one run. Keys set in the terminal take precedence. Keep key files out of Git.

## What you can do

| Capability | What Jarvis can do |
| --- | --- |
| Explore a project | List directory contents and find files or folders by name, glob, or regular expression. |
| Read and search code | Open text files and search their contents with a regular expression. Search results include file names and line numbers. |
| Inspect files | Check the type, size, timestamps, and permissions of a file or directory. |
| Run Bash on request | Propose terminal commands in an interactive terminal. Each command needs your approval. |
| Follow the work | Read the streamed answer on standard output. Tool activity and token usage appear on standard error. |

Each invocation starts a fresh session and runs one prompt. You can choose a provider and override its default with any model ID on your account that supports tool calls.

```sh
mypi -p "Find where the API routes are registered and show the relevant files"
mypi --provider openai --model gpt-4o-mini -p "Which tests cover the login flow?"
mypi --provider anthropic -p "Walk me through the data flow from request to response"
```

## Shell commands and project data

Run Jarvis from the project folder you want it to inspect. Its built-in file tools are read-only. They check that resolved paths stay inside that folder and skip `.git` and `.env` files, including `.env.*`. Jarvis sends your prompt and the contents returned by its tools to the selected provider. Review your provider’s data policy before using it on private code.

From an interactive terminal, run `mypi -p "Run git status and summarize the changes"`. Jarvis shows each command and runs it only when you type `yes`. Press Enter, type anything else, or close the prompt to decline. Pass `--no-shell` for a read-only session. Jarvis also uses read-only tools when input or standard error is redirected and approval is unavailable. On Windows, install [Git for Windows](https://git-scm.com/install/windows) to use Git Bash. macOS and Linux use `bash` from `PATH`.

Approved commands run with your operating system permissions in the current folder. They can access other files, use the network, or modify your system. Review the full command before approving. Shell commands default to a 30-second timeout and support up to 120 seconds. The Bash tool returns a bounded tail of the command’s output.

## Troubleshooting

| If you see | Try this |
| --- | --- |
| `mypi` is missing after install | Open a new terminal and confirm the directory reported by `npm prefix -g` is on your Windows `PATH`. On macOS and Linux, check its `bin` subdirectory. |
| PowerShell blocks `mypi.ps1` | Run `mypi.cmd --help`, then use `mypi.cmd` in your usual commands. |
| A missing API key or a `401` response | Check that the correct provider key is set in the current terminal. Set `--provider` explicitly if you are using OpenAI or Anthropic. |
| A connection error with `anthropic` | Check network access to the Claude API. If you set `ANTHROPIC_BASE_URL`, confirm the custom endpoint is reachable. |
| Model unavailable or rate limited | Check your provider’s model access and quota. Use `--model` to select another tool-capable model. |
| Git Bash is missing | Install Git for Windows. For a custom installation, add its Bash directory to `PATH`. The built-in file tools work without Bash. |
| `--allow-shell` requires an interactive terminal | Run it in an interactive terminal. Omit the flag for automated or redirected runs. |

## Develop and package

```sh
git clone --branch feat/cli https://github.com/StackedByAdit/ClaudeCode.git
cd ClaudeCode
npm ci
npm run dev -- --help
npm test
npm pack --dry-run
npm pack
```

`npm run build` compiles TypeScript to `dist/`. The `mypi` launcher in `bin/` runs that JavaScript. The CLI in `src/main.ts` parses options and streams output, `src/agent/` runs the model and tool loop, `src/providers/` adapts model APIs, and `src/tools/` implements local inspection and the optional Bash tool.

## License

Jarvis is released under the [ISC License](LICENSE).
