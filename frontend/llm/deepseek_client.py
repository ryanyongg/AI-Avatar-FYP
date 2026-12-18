import os
import requests
from dotenv import load_dotenv

load_dotenv()
DEEPSEEK_API_KEY = os.getenv("DEEPSEEK_API_KEY")

class DeepSeekClient:
    def __init__(self, model="deepseek-chat"):
        self.api_key = DEEPSEEK_API_KEY
        self.model = model
        self.url = "https://api.deepseek.com/chat/completions"

    def ask(self, messages, temperature=0.7):
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json"
        }
        body = {
            "model": self.model,   # ensure DeepSeek V3 model is used
            "messages": messages,
            "temperature": temperature
        }
        resp = requests.post(self.url, headers=headers, json=body)
        resp.raise_for_status()
        return resp.json()["choices"][0]["message"]["content"]
