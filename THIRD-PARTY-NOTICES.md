# Third-Party Open-Source Notices

Wallpaper++ bundles and optionally downloads 100% open-source, locally executed AI runtimes and models for offline subtitle recognition and translation, with zero cloud dependency and zero regional usage restrictions:

| Component | Project / Publisher | License | Source |
| :--- | :--- | :--- | :--- |
| **whisper.cpp** (`whisper-server.exe`) | Georgi Gerganov & contributors | MIT License | https://github.com/ggml-org/whisper.cpp |
| **Whisper small** (`ggml-small-q5_1.bin`, built-in Fast tier) | OpenAI (GGML quantization via whisper.cpp) | MIT License | https://huggingface.co/ggerganov/whisper.cpp |
| **Whisper large-v3-turbo** (`ggml-large-v3-turbo-q5_0.bin`, optional Quality tier) | OpenAI (GGML quantization via whisper.cpp) | MIT License | https://huggingface.co/ggerganov/whisper.cpp |
| **Silero VAD v5.1.2** (`ggml-silero-v5.1.2.bin`) | Silero Team (GGML conversion via whisper.cpp) | MIT License | https://huggingface.co/ggml-org/whisper-vad |
| **llama.cpp** (`llama-server.exe`, Vulkan & CPU backends) | Georgi Gerganov & contributors | MIT License | https://github.com/ggml-org/llama.cpp |
| **Qwen2.5-0.5B-Instruct** (`qwen2.5-0.5b-instruct-q4_k_m.gguf`, built-in Fast tier) | Qwen Team, Alibaba Cloud | Apache License 2.0 | https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF |
| **Qwen2.5-1.5B-Instruct** (`qwen2.5-1.5b-instruct-q4_k_m.gguf`, optional Quality tier) | Qwen Team, Alibaba Cloud | Apache License 2.0 | https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF |

## License Summaries

### MIT License
Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files, to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, subject to including the copyright and permission notices.

### Apache License 2.0 (Qwen2.5-0.5B-Instruct & Qwen2.5-1.5B-Instruct)
Licensed under the Apache License, Version 2.0 (the "License"); you may not use these model weights except in compliance with the License. You may obtain a copy of the License at http://www.apache.org/licenses/LICENSE-2.0.
