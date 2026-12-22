# AI Avatar: Virtual Assistant with Natural Language Understanding

A real-time **3D AI assistant** that answers questions about NYP's **Diploma in AI & Data Engineering (DADE)**. Visitors type or speak a question, and the avatar replies out loud with synced lip movements, using answers grounded in the official DADE webpage.

Final Year Project for the Diploma in AI & Data Engineering (Nanyang Polytechnic), by **Ryan Yong**.

**Case study:** [ryanyongg.github.io/AI-Avatar-FYP](https://ryanyongg.github.io/AI-Avatar-FYP/) ([PDF](docs/case-study.pdf))

---

## Why it was built

During open houses and school visits, visitors ask the same questions about DADE again and again: course structure, entry requirements, internships and careers. Staff end up repeating the same explanations all day, and static webpages don't hold visitors' attention.

**Goal:** an interactive assistant that gives **accurate, consistent and engaging** DADE information and lightens the load on staff during events.

## What it does

- Takes **text or voice** questions in the browser
- Retrieves **verified DADE information** with a RAG pipeline
- Generates **grounded answers** with DeepSeek V3
- **Speaks** the answer with ElevenLabs text-to-speech
- **Lip-syncs** the 3D avatar to the audio using Rhubarb phoneme timings
- Shows the answer in **timed subtitle-style bubbles**, plus a chat history
- Runs entirely in the browser, with all services in **Docker**

---

## How it works

```mermaid
flowchart LR
    U[User<br/>text or voice] --> F[Frontend<br/>React Three Fiber]
    F --> B[Backend<br/>Node.js]
    B -->|DADE question| R[RAG server<br/>FastAPI + FAISS]
    R -->|top snippets| B
    B --> L[DeepSeek V3<br/>grounded answer]
    L --> T[ElevenLabs<br/>speech audio]
    T --> P[Rhubarb<br/>phoneme timings]
    P --> F
```

The system has three parts, each in its own Docker container:

| Part | Tech | Job |
|---|---|---|
| **RAG server** | Python, FastAPI | Scraping, cleaning, embeddings, retrieval |
| **Backend** | Node.js | Intent detection, RAG retrieval, LLM, text-to-speech, lipsync |
| **Frontend** | React, React Three Fiber | 3D avatar, UI, animations, lipsync playback |

### RAG pipeline

Every answer comes from the official DADE webpage, not from the model's own memory.

1. **Scrape:** Firecrawl pulls the DADE webpage into `raw_scraped.json`
2. **Clean and structure:** removes navigation and noise, splits content by headings, and labels each block (entry requirements, modules, internships, careers, and so on) → `clean_blocks.json`
3. **Build the facts store:** produces `facts_store.json` with section labels, headings and clean text
4. **Embed:** splits text into ~300-word chunks with a 60-word overlap and embeds them with **MiniLM-L6-v2**
5. **Retrieve:** finds the top snippets with **FAISS** (cosine similarity)
6. **Rerank:** normalises the query (e.g. turns "cut off" into the official term), detects the topic, adds hint terms, and boosts snippets from the matching section

### Backend pipeline

1. **Intent detection:** sorts each query as academic, casual, combined or unknown, so only course questions use RAG grounding
2. **RAG retrieval:** gets context snippets and puts them in a structured prompt
3. **DeepSeek V3:** generates a grounded answer as strict JSON
4. **ElevenLabs:** turns the text into speech (MP3 for playback, WAV for Rhubarb)
5. **Rhubarb:** extracts phoneme timings for the lips, falling back to neutral frames if it fails so the avatar never freezes
6. **Queueing:** text, audio and lipsync frames are packaged together and played one message at a time

### Frontend

- **Avatar:** made with Ready Player Me, with idle and talking animations from Mixamo. The animations are cleaned to remove extra bones, root motion and scale tracks
- **Animation blending:** idle and talking animations run together, and their weights shift with half-life interpolation for smooth transitions
- **Lipsync engine:** blends mouth shapes (morph targets) from phoneme timings and viseme mappings, with a controlled decay so the mouth doesn't snap
- **Subtitle bubbles:** long answers are split into 13-word chunks timed to the audio
- **UI:** text input, speech recognition, chat history, camera zoom and loading indicators, with Framer Motion transitions

---

## Choosing the language model

Several models were tested with the same questions and the same RAG context:

| Model | Result |
|---|---|
| Qwen 2.5 | Detailed, but sometimes added content not in the context and struggled with strict JSON |
| Phi-3 Mini | Fast, but answers were sometimes too short or incomplete, and formatting varied |
| Local models (Ollama) | Speed depended heavily on the laptop's hardware; grounding was inconsistent |
| **DeepSeek V3** | **Stayed within the context, produced clean JSON and had steady latency. It was also cost-efficient** |

**Example question: "How long is the diploma?"**
- Qwen 2.5 added speculative content about external programmes
- Phi-3 Mini said "The diploma is 3 years.", which is accurate but bare
- A local LLaMA model was vague
- DeepSeek V3: *"The Diploma in AI and Data Engineering has a duration of 3 years."*

## Problems solved

| Problem | Solution |
|---|---|
| **Avatar distorted and drifted.** Mixamo animations had bones the Ready Player Me model doesn't have, plus root motion and scale changes | Cleaned the animation clips to keep only the avatar's own bones and removed root motion and scale tracks |
| **Lipsync froze or went out of sync.** Rhubarb sometimes couldn't read the audio | Converted every file to standard WAV before Rhubarb, and added a fallback (neutral frames plus amplitude-based lipsync) |
| **Retrieval returned general content.** Questions about modules or internships got the course overview | Added query normalisation, topic detection with hint terms, and section-aware reranking |
| **Noisy scraped data.** Firecrawl output had navigation text, repeated elements and broken HTML | Built a cleaning pipeline that removes noise, splits by headings and labels each section |

---

## Tech stack

| Area | Tools |
|---|---|
| AI | DeepSeek V3, ElevenLabs |
| RAG | Firecrawl, MiniLM-L6-v2, FAISS |
| Frontend | React, React Three Fiber, Vite, Tailwind CSS, Framer Motion |
| Backend | Node.js, Rhubarb Lip Sync, ffmpeg |
| RAG server | Python, FastAPI |
| 3D assets | Ready Player Me, Mixamo |
| Deployment | Docker, Docker Compose |

---

## Running it

### You need
- **Docker Desktop**, running
- **bash**: built into macOS and Linux; on Windows, install Git for Windows or use WSL
- API keys for **DeepSeek**, **ElevenLabs** and **Firecrawl**, in `backend/.env`. API keys are never committed to this repo

### Start

macOS / Linux:
```bash
chmod +x start.sh   # first time only
./start.sh
```

Windows (PowerShell or Command Prompt):
```powershell
bash start.sh
```

The script shows a menu:

```text
1) Start full stack (rag + backend + frontend, wait until ready)
2) Re-run Firecrawl scraping pipeline (RAG data)
3) Rebuild and restart Docker stack after code changes
4) Stop all containers for this project
q) Quit
```

Choose **1**, then open **http://localhost:5173**.

| Option | When to use it |
|---|---|
| **2: Re-scrape** | The DADE webpage has changed. Then run `docker compose build rag && docker compose up -d` |
| **3: Rebuild** | After changing code or Dockerfiles (same as `docker compose down && docker compose up --build -d`) |
| **4: Stop** | Stops the frontend, backend and RAG containers |

### Troubleshooting

- **Site doesn't open:** check Docker Desktop is running, then run `start.sh` again and choose 1
- **Text appears but no audio or lip movement:** check the backend logs with `docker compose logs -f backend`. If the ElevenLabs key has run out of credits, text still works but audio stops

---

## Future improvements

- Support for other diplomas
- Answers in other languages (e.g. Chinese, Malay)
- More expressive avatar: blinking, eye movement, gestures
- Offline fallback model for unstable internet
- Analytics dashboard of common questions
- Lower latency

## Acknowledgements

- Supervisor: **Mr Lim De Yi**

## Contact

**Ryan Yong**: [ryanyong05@gmail.com](mailto:ryanyong05@gmail.com)
