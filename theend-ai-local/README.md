# TheEnd AI — local free runner

This version removes the paid OpenAI API dependency for inference. It runs a local Ollama model on your Windows PC.

## Start
1. Install Ollama for Windows from https://ollama.com/download/windows if it is not installed.
2. Install Python 3.10+ if needed.
3. Double-click `START_THEEND_AI.bat`. It downloads `qwen2.5:7b` (roughly 4.7 GB) once, then starts the local agent.
4. Keep the black runner window open.
5. Open https://theend-ai.onrender.com and submit a task.

## What it can do now
- Answer and plan using a local Qwen model.
- Calculate.
- Create, list, and read text files inside `%USERPROFILE%\TheEndAI_Workspace`.
- Report current local time.
- Use up to 8 tool-calling rounds per task.

## Important limits
- Model inference is local; no per-token API charge.
- Requires disk space, RAM and a capable CPU/GPU. 7B quantized model download is several GB; generation can be slow on CPU.
- The hosted site connects to the local runner at 127.0.0.1:8765. If the browser blocks this local connection, use the local runner endpoint directly or open the site in a browser that permits localhost access from this origin.
- This is not yet a general computer-control or video-generation agent. It deliberately does not run arbitrary shell commands or delete files.
- Cloud Render service remains deployed but the local runner does not use its OpenAI API key.
- Tasks and files stay on the PC. The local runner binds only to 127.0.0.1.

## Security
Only the listed tools are exposed. File access is restricted to TheEndAI_Workspace. Do not expose port 8765 to the internet.
