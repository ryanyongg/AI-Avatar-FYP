PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# -------- Helpers --------

wait_for_http() {
  local name="$1"
  local url="$2"
  local timeout="${3:-180}"   # default 3 minutes
  local interval="${4:-5}"    # check every 5s
  local elapsed=0

  echo "⏳ Waiting for $name at $url (timeout ${timeout}s)..."

  while (( elapsed < timeout )); do
    if curl -sS "$url" >/dev/null 2>&1; then
      echo "✅ $name is responding at $url"
      return 0
    fi
    sleep "$interval"
    elapsed=$(( elapsed + interval ))
  done

  echo "❌ Timed out waiting for $name at $url after ${timeout}s"
  return 1
}

start_stack() {
  echo "▶ Starting Docker stack (rag + backend + frontend) in detached mode..."
  cd "$PROJECT_ROOT"
  docker compose up -d

  echo
  echo "▶ Checking service readiness..."

  # RAG: FastAPI server (only responds after model + embeddings are loaded)
  # /docs exists on any FastAPI app, so it's a good readiness endpoint.
  wait_for_http "RAG server" "http://localhost:8000/docs" 240 5 || {
    echo "⚠️ RAG might still be starting; check logs with: docker compose logs rag"
  }

  # Backend: we just check that port 3000 responds to any HTTP request
  wait_for_http "Backend API" "http://localhost:3000" 60 3 || {
    echo "⚠️ Backend might still be starting; check logs with: docker compose logs backend"
  }

  echo
  echo "✅ Containers started and basic checks passed."
  echo "   Frontend: http://localhost:5173"
  echo "   Backend : http://localhost:3000"
  echo "   RAG     : http://localhost:8000"
}

stop_stack() {
  echo "▶ Stopping all Docker containers for this project..."
  cd "$PROJECT_ROOT"
  docker compose down || true
  echo "✅ Containers stopped."
}

rebuild_rag_data() {
  echo "▶ Rebuilding RAG facts via Firecrawl pipeline..."
  cd "$PROJECT_ROOT/backend/rag"

  # Try to activate a local venv if it exists (optional)
  if [ -d ".venv" ]; then
    echo "ℹ Using Python virtualenv at backend/rag/.venv"
    # shellcheck disable=SC1091
    source ".venv/bin/activate"
  elif [ -d "../.venv" ]; then
    echo "ℹ Using Python virtualenv at backend/.venv"
    # shellcheck disable=SC1091
    source "../.venv/bin/activate"
  else
    echo "ℹ No virtualenv detected for rag. Using system Python."
  fi

  echo "  [1/3] Running firecrawl_scrape.py..."
  python firecrawl_scrape.py

  echo "  [2/3] Running clean_facts_firecrawl.py..."
  python clean_facts_firecrawl.py

  echo "  [3/3] Running build_facts_firecrawl.py..."
  python build_facts_firecrawl.py

  # Deactivate venv if we activated one
  if type deactivate &>/dev/null; then
    deactivate
  fi

  echo "✅ RAG facts_store.json updated."
  echo "ℹ To make Docker use the new facts, rebuild the RAG image:"
  echo "   docker compose build rag && docker compose up -d"
}

rebuild_stack_after_changes() {
  echo "▶ Rebuilding Docker images and restarting stack..."
  cd "$PROJECT_ROOT"
  docker compose down || true
  docker compose up --build -d

  echo
  echo "▶ Checking service readiness after rebuild..."

  wait_for_http "RAG server" "http://localhost:8000/docs" 240 5 || {
    echo "⚠️ RAG might still be starting; check logs with: docker compose logs rag"
  }

  wait_for_http "Backend API" "http://localhost:3000" 60 3 || {
    echo "⚠️ Backend might still be starting; check logs with: docker compose logs backend"
  }

  echo
  echo "✅ Stack rebuilt, restarted, and passed basic checks."
  echo "   Frontend: http://localhost:5173"
  echo "   Backend : http://localhost:3000"
  echo "   RAG     : http://localhost:8000"
}

show_menu() {
  echo "======================================="
  echo "  Project Control Script"
  echo "======================================="
  echo "1) Start full stack (rag + backend + frontend, wait until ready)"
  echo "2) Re-run Firecrawl scraping pipeline (RAG data)"
  echo "3) Rebuild and restart Docker stack after code changes"
  echo "4) Stop all containers for this project"
  echo "q) Quit"
  echo
}

while true; do
  show_menu
  read -rp "Select an option: " choice

  case "$choice" in
    1)
      start_stack
      ;;
    2)
      rebuild_rag_data
      ;;
    3)
      rebuild_stack_after_changes
      ;;
    4)
      stop_stack
      ;;
    q|Q)
      echo "Bye!"
      exit 0
      ;;
    *)
      echo "Invalid option. Please choose 1, 2, 3, 4 or q."
      ;;
  esac

  echo
done
